FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json ./
RUN npm install --no-audit --no-fund
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build
ENV NODE_ENV=production
# Supabase's database pooler presents a certificate from Supabase's own root CA; trust it so TLS stays verified.
ENV NODE_EXTRA_CA_CERTS=/app/db/supabase-ca.crt
EXPOSE 3000
USER node
CMD ["npm", "start"]
