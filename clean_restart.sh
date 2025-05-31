#!/bin/bash

# Kill any existing Python processes running our server
echo "Stopping any existing servers..."
pkill -f "python run_server.py" || true
pkill -f "uvicorn main:app" || true

# Wait a moment for processes to fully stop
sleep 2

# Clear any browser cache by adding a timestamp to static files
echo "Starting fresh server..."

# Start the server
python run_server.py