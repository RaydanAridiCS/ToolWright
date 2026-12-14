# syntax=docker/dockerfile:1
#
# Production image for the Toolwright web app (Next.js standalone output).
#
#   docker build -t toolwright \
#     --build-arg NEXT_PUBLIC_SITE_URL=https://toolwright.com \
#     --build-arg NEXT_PUBLIC_REPO_URL=https://github.com/your-org/toolwright .
#   docker run -p 3000:3000 -e DATABASE_URL=postgres://... toolwright
#
# Database migrations run on every start, before the server (a no-op when there is nothing new; if they fail the
# site starts anyway). To run them by hand in the server's terminal: node migrator/migrate.mjs
# Request board moderation (list, set-status, remove, remove-votes; a dry run unless --yes), in the same terminal:
#   node migrator/moderate.mjs help
# As a one-off job from a checkout instead:
#   docker build --target migrate -t toolwright-migrate .
#   docker run --rm -e DATABASE_URL=postgres://... toolwright-migrate
#
# See docs/maintainers.md.

ARG NODE_VERSION=22

# ---------- build: install dependencies and compile ----------
FROM node:${NODE_VERSION}-alpine AS build
WORKDIR /app

RUN corepack enable

# Copy only the manifests first so the dependency layer is cached until they change.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY apps/web/package.json apps/web/
COPY packages/core/package.json packages/core/
COPY packages/db/package.json packages/db/
COPY packages/tools/package.json packages/tools/
COPY packages/ui/package.json packages/ui/
RUN --mount=type=cache,id=pnpm,target=/root/.local/share/pnpm/store pnpm install --frozen-lockfile

COPY . .

# NEXT_PUBLIC_* values are inlined into the browser bundle, so they must be known at build time.
ARG NEXT_PUBLIC_SITE_URL=https://toolwright.com
ARG NEXT_PUBLIC_REPO_URL=https://github.com/RaydanAridiCS/toolwright
# Build workers: lower this if the build is killed for lack of memory, raise it for faster builds.
ARG NEXT_BUILD_CPUS=4
ENV NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL \
    NEXT_PUBLIC_REPO_URL=$NEXT_PUBLIC_REPO_URL \
    NEXT_BUILD_CPUS=$NEXT_BUILD_CPUS \
    NEXT_TELEMETRY_DISABLED=1 \
    NEXT_OUTPUT=standalone
RUN pnpm run build

# The runtime migrator: the script, the committed SQL and its two dependencies, in a folder of their own so they
# do not depend on what Next.js traced into the standalone output. -L copies pnpm's symlinked packages as real files.
# The moderation command is bundled into one file with everything it needs, because the image has no TypeScript.
RUN mkdir -p /migrator/node_modules \
 && cp packages/db/scripts/migrate.mjs /migrator/ \
 && node packages/db/scripts/build-moderate.mjs /migrator/moderate.mjs \
 && cp -r packages/db/drizzle /migrator/drizzle \
 && cp -rL packages/db/node_modules/drizzle-orm packages/db/node_modules/postgres /migrator/node_modules/

# ---------- migrate: optional one-off job that applies SQL migrations ----------
FROM build AS migrate
ENV NODE_ENV=production
CMD ["pnpm", "run", "db:migrate"]

# ---------- runner: the small image that actually serves traffic ----------
FROM node:${NODE_VERSION}-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0

# Run as an unprivileged user.
RUN addgroup -S -g 1001 nodejs && adduser -S -u 1001 -G nodejs nextjs

# The standalone folder contains the server plus only the node_modules it needs.
COPY --from=build --chown=nextjs:nodejs /app/apps/web/.next/standalone ./
# Static assets and public files are not part of the standalone trace.
COPY --from=build --chown=nextjs:nodejs /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=nextjs:nodejs /app/apps/web/public ./apps/web/public
COPY --from=build --chown=nextjs:nodejs /migrator ./migrator

USER nextjs
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# Apply new migrations, then serve. The tools never touch the database, so a failed migration is logged and the
# site starts anyway (/api/health then says what is wrong). exec keeps the server as PID 1 so it receives signals.
CMD ["sh", "-c", "node migrator/migrate.mjs || echo 'migrate: starting the site anyway; the request board needs the database fixed'; exec node apps/web/server.js"]
