package api

import (
	"context"
	"errors"
	"net/http"
	"net/mail"
	"regexp"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"

	"tooki/internal/database/db"
	"tooki/internal/httpx"
)

var (
	slugRe   = regexp.MustCompile(`^[a-z0-9](?:[a-z0-9-]{1,30})[a-z0-9]$`)
	reserved = map[string]bool{"api": true, "admin": true, "login": true, "docs": true, "healthz": true,
		"www": true, "static": true, "assets": true, "signup": true, "metrics": true, "health": true, "app": true}
	// Precomputed so unknown-email logins cost the same as wrong-password ones.
	dummyHash, _ = hashPassword("dummy-password-for-timing")
)

type credentials struct {
	Email         string `json:"email"`
	Password      string `json:"password"`
	WorkspaceSlug string `json:"workspace_slug"`
}

type userResp struct {
	ID            string `json:"id"`
	Email         string `json:"email"`
	WorkspaceSlug string `json:"workspace_slug"`
}

// Who may create a workspace (SIGNUPS).
const (
	SignupsOpen   = "open"   // anyone who can reach the dashboard
	SignupsFirst  = "first"  // only the first person, on a new gateway
	SignupsClosed = "closed" // nobody

	signupsClosed = "signups are closed on this gateway"
)

var errSignupsClosed = errors.New(signupsClosed)

func (s *Server) signupOpen(ctx context.Context, q *db.Queries) (bool, error) {
	switch s.Signups {
	case SignupsOpen, "":
		return true, nil
	case SignupsFirst:
		taken, err := q.UsersExist(ctx)
		return !taken, err
	}
	return false, nil
}

// createUser adds the workspace. With SignupsFirst it checks again under a lock,
// so two people signing up at the same moment can't both be first.
func (s *Server) createUser(ctx context.Context, p db.CreateUserParams) (u db.User, err error) {
	if s.Signups != SignupsFirst {
		return s.q.CreateUser(ctx, p)
	}
	err = pgx.BeginFunc(ctx, s.Pool, func(tx pgx.Tx) error {
		q := s.q.WithTx(tx)
		if err := q.LockSignups(ctx); err != nil {
			return err
		}
		if open, err := s.signupOpen(ctx, q); err != nil {
			return err
		} else if !open {
			return errSignupsClosed
		}
		u, err = q.CreateUser(ctx, p)
		return err
	})
	return u, err
}

// authConfig tells the public pages whether to offer a signup.
func (s *Server) authConfig(w http.ResponseWriter, r *http.Request) {
	open, err := s.signupOpen(r.Context(), s.q)
	if err != nil {
		httpx.Error(w, http.StatusServiceUnavailable, "service unavailable")
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]bool{"signup_open": open})
}

func passwordLenOK(p string) bool { return len(p) >= 10 && len(p) <= 128 }

func (s *Server) signup(w http.ResponseWriter, r *http.Request) {
	if !s.ipAllowed(w, r) {
		return
	}
	if open, err := s.signupOpen(r.Context(), s.q); err != nil {
		httpx.Error(w, http.StatusServiceUnavailable, "service unavailable")
		return
	} else if !open {
		httpx.Error(w, http.StatusForbidden, signupsClosed)
		return
	}
	var in credentials
	if !decode(w, r, &in) {
		return
	}
	addr, err := mail.ParseAddress(strings.TrimSpace(in.Email))
	if err != nil || addr.Address != strings.TrimSpace(in.Email) || len(addr.Address) > 254 {
		httpx.Error(w, http.StatusBadRequest, "invalid email")
		return
	}
	email := strings.ToLower(addr.Address)
	if !passwordLenOK(in.Password) {
		httpx.Error(w, http.StatusBadRequest, "password must be 10-128 characters")
		return
	}
	slug := strings.ToLower(in.WorkspaceSlug)
	if !slugRe.MatchString(slug) || strings.Contains(slug, "--") {
		httpx.Error(w, http.StatusBadRequest, "workspace_slug must be 3-32 chars: lowercase letters, digits and hyphens, not starting or ending with a hyphen")
		return
	}
	if reserved[slug] {
		httpx.Error(w, http.StatusBadRequest, "workspace_slug is reserved")
		return
	}
	release, ok := s.thr.acquire(r.Context())
	if !ok {
		httpx.Error(w, http.StatusServiceUnavailable, "service busy")
		return
	}
	hash, err := hashPassword(in.Password)
	release()
	if err != nil {
		httpx.Error(w, http.StatusInternalServerError, "internal error")
		return
	}
	u, err := s.createUser(r.Context(), db.CreateUserParams{Email: email, WorkspaceSlug: slug, PasswordHash: hash})
	if err != nil {
		if errors.Is(err, errSignupsClosed) { // somebody else was first
			httpx.Error(w, http.StatusForbidden, signupsClosed)
			return
		}
		var pe *pgconn.PgError
		if errors.As(err, &pe) && pe.Code == "23505" {
			httpx.Error(w, http.StatusConflict, "email or workspace_slug already taken")
			return
		}
		s.Log.Error("signup failed", "request_id", reqID(r), "err_class", errClass(err))
		httpx.Error(w, http.StatusInternalServerError, "internal error")
		return
	}
	if !s.startSession(w, r, u) {
		return
	}
	httpx.JSON(w, http.StatusCreated, toUserResp(u))
}

func (s *Server) login(w http.ResponseWriter, r *http.Request) {
	if !s.ipAllowed(w, r) {
		return
	}
	var in credentials
	if !decode(w, r, &in) {
		return
	}
	email := strings.ToLower(strings.TrimSpace(in.Email))
	if wait := s.thr.lockedFor(email); wait > 0 {
		tooMany(w, wait)
		return
	}
	u, err := s.q.GetUserByEmail(r.Context(), email)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		httpx.Error(w, http.StatusServiceUnavailable, "service unavailable")
		return
	}
	release, ok := s.thr.acquire(r.Context())
	if !ok {
		httpx.Error(w, http.StatusServiceUnavailable, "service busy")
		return
	}
	hash := dummyHash // unknown email costs the same as a wrong password
	if err == nil {
		hash = u.PasswordHash
	}
	good := verifyPassword(in.Password, hash)
	release()
	if err != nil || !good {
		s.thr.recordFailure(email)
		httpx.Error(w, http.StatusUnauthorized, "invalid email or password")
		return
	}
	s.thr.clearFailures(email)
	if !s.startSession(w, r, u) {
		return
	}
	httpx.JSON(w, http.StatusOK, toUserResp(u))
}

func (s *Server) startSession(w http.ResponseWriter, r *http.Request, u db.User) bool {
	// Replace any session the browser already holds (prevents fixation/reuse).
	_ = s.sess.destroy(r.Context(), w, r)
	err := s.sess.create(r.Context(), w, session{UserID: uuid.UUID(u.ID.Bytes).String(), Email: u.Email, Slug: u.WorkspaceSlug, Epoch: u.SessionEpoch})
	if err != nil {
		s.Log.Error("session create failed", "request_id", reqID(r), "err_class", errClass(err))
		httpx.Error(w, http.StatusServiceUnavailable, "service unavailable")
		return false
	}
	return true
}

func (s *Server) logout(w http.ResponseWriter, r *http.Request) {
	if err := s.sess.destroy(r.Context(), w, r); err != nil {
		// Cookie is cleared but the server-side session may still exist: say so.
		httpx.Error(w, http.StatusServiceUnavailable, "service unavailable")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// changePassword needs the current password too, so an open browser is not enough
// to take over a workspace. Every other session ends.
func (s *Server) changePassword(w http.ResponseWriter, r *http.Request) {
	if !s.ipAllowed(w, r) {
		return
	}
	var in struct {
		Current string `json:"current_password"`
		New     string `json:"new_password"`
	}
	if !decode(w, r, &in) {
		return
	}
	if !passwordLenOK(in.New) {
		httpx.Error(w, http.StatusBadRequest, "new password must be 10-128 characters")
		return
	}
	if in.New == in.Current {
		httpx.Error(w, http.StatusBadRequest, "the new password is the same as the current one")
		return
	}
	id := userUUID(sessionFrom(r))
	// Counted apart from logins: strangers failing to log in must not block the owner here.
	fails := "password:" + sessionFrom(r).UserID
	if wait := s.thr.lockedFor(fails); wait > 0 {
		tooMany(w, wait)
		return
	}
	u, err := s.q.GetUserByID(r.Context(), id)
	if err != nil {
		httpx.Error(w, http.StatusServiceUnavailable, "service unavailable")
		return
	}
	release, ok := s.thr.acquire(r.Context())
	if !ok {
		httpx.Error(w, http.StatusServiceUnavailable, "service busy")
		return
	}
	var hash string
	good := verifyPassword(in.Current, u.PasswordHash)
	if good {
		hash, err = hashPassword(in.New)
	}
	release()
	if !good {
		s.thr.recordFailure(fails)
		httpx.Error(w, http.StatusUnprocessableEntity, "current password is wrong")
		return
	}
	if err != nil {
		httpx.Error(w, http.StatusInternalServerError, "internal error")
		return
	}
	u, err = s.q.ChangePassword(r.Context(), db.ChangePasswordParams{ID: id, OldHash: u.PasswordHash, NewHash: hash})
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.Error(w, http.StatusConflict, "the password was just changed somewhere else")
		return
	}
	if err != nil {
		s.dbError(w, r, err)
		return
	}
	s.thr.clearFailures(fails)
	s.thr.clearFailures(u.Email)
	if !s.startSession(w, r, u) { // Redis is down: the change stands, and the next request asks for a login
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *Server) me(w http.ResponseWriter, r *http.Request) {
	ss := sessionFrom(r)
	httpx.JSON(w, http.StatusOK, userResp{ID: ss.UserID, Email: ss.Email, WorkspaceSlug: ss.Slug})
}

func toUserResp(u db.User) userResp {
	return userResp{ID: uuid.UUID(u.ID.Bytes).String(), Email: u.Email, WorkspaceSlug: u.WorkspaceSlug}
}

func userUUID(ss *session) pgtype.UUID {
	id, _ := uuid.Parse(ss.UserID)
	return pgtype.UUID{Bytes: id, Valid: true}
}
