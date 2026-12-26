# Lesson Arcade web server. Build from the repository root:
#   docker build -f classroom/Dockerfile -t lesson-arcade .
#   docker run -p 8080:8080 -e ANTHROPIC_API_KEY=sk-ant-... lesson-arcade
FROM node:22-alpine
WORKDIR /srv/classroom
COPY classroom/package.json classroom/package-lock.json ./
RUN npm ci --omit=dev
COPY classroom/app ./app
COPY classroom/server ./server
# Only the simulations listed in server/sims.mjs (game/ folders, ga.json and covers).
COPY games/circuits /srv/games/circuits
COPY games/reaction /srv/games/reaction
COPY games/ecology /srv/games/ecology
COPY games/genetics /srv/games/genetics
COPY games/weather /srv/games/weather
COPY games/harmony /srv/games/harmony
COPY games/sorter /srv/games/sorter
ENV HOST=0.0.0.0 PORT=8080
EXPOSE 8080
USER node
CMD ["node", "server/server.mjs"]
