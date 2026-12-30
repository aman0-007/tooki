FROM golang:1.26.12-alpine AS build
WORKDIR /src
COPY backend/go.mod backend/go.sum ./
RUN go mod download
COPY backend/cmd ./cmd
COPY backend/internal ./internal
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/gateway ./cmd/gateway

# Only for "make loadtest"
FROM build AS build-loadtest
RUN CGO_ENABLED=0 go build -trimpath -o /out/loadtest ./cmd/loadtest
FROM gcr.io/distroless/static-debian12:nonroot AS loadtest
COPY --from=build-loadtest /out/loadtest /loadtest
ENTRYPOINT ["/loadtest"]

FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=build /out/gateway /gateway
COPY docs/openapi.yaml /docs/openapi.yaml
ENV OPENAPI_PATH=/docs/openapi.yaml
USER nonroot:nonroot
EXPOSE 8080 8081
ENTRYPOINT ["/gateway"]
