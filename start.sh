#!/bin/sh
set -e

echo "Starting Plumio..."

# Start backend
echo "Starting backend on port 3001..."
cd /app/backend
node dist/index.js &
BACKEND_PID=$!

# Give backend time to start
sleep 5

# Start frontend
echo "Starting frontend on port 3000..."
cd /app/frontend
PORT=3000 node "${1:-.output/server/index.mjs}" &
FRONTEND_PID=$!

echo "Plumio started successfully!"
echo "Backend PID: $BACKEND_PID"
echo "Frontend PID: $FRONTEND_PID"

# Wait for any process to exit
wait -n

# Exit with status of process that exited first
exit $?
