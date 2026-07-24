FROM osrm/osrm-backend:v5.27.1

# Install Node.js (Node 20) and npm
RUN apt-get update && apt-get install -y curl && \
    curl -fsSL https://deb.nodesource.com/setup_20.x | bash - && \
    apt-get install -y nodejs && \
    apt-get clean && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Copy application files (excluding those in .gitignore)
COPY package*.json ./
RUN npm install

COPY . .

# Build NestJS app
RUN npm run build

# Expose NestJS port
EXPOSE 3001

# Start script to run both OSRM (background) and NestJS (foreground)
CMD osrm-routed --algorithm mld gerbangkertosusila.osrm & npm run start
