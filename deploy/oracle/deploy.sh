#!/usr/bin/env bash
# Run in Oracle Cloud Shell: bash deploy.sh <your VM's public IP>
# Copies NULL to the VM and runs the setup there.
set -e
IP="$1"; [ -n "$IP" ] || { echo "Usage: bash deploy.sh <public IP>"; exit 1; }
cd "$(dirname "$0")"
scp -o StrictHostKeyChecking=accept-new null-server.mjs site.html setup.sh ubuntu@"$IP":/tmp/
ssh ubuntu@"$IP" "mkdir -p ~/null && mv /tmp/null-server.mjs /tmp/site.html /tmp/setup.sh ~/null/ && sudo bash ~/null/setup.sh ${2:-}"
