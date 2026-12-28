# Railway build for «طريق النجاح».
# The client is bundled at image-build time; the Bun server serves the
# bundle, the JSON action API, uploaded images, and SQLite data.
FROM oven/bun:1 AS build
WORKDIR /app

COPY package.json ./
RUN bun install

COPY . .
RUN bun run build

FROM oven/bun:1 AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV DATA_DIR=/data

COPY package.json ./
RUN bun install --production

COPY --from=build /app/dist ./dist
COPY --from=build /app/server ./server
COPY --from=build /app/drizzle ./drizzle

# Railway injects PORT. Attach a Railway Volume mounted at /data so the
# SQLite database and uploaded profile/team images survive redeploys.
CMD ["bun", "run", "start"]
