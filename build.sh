#!/bin/sh
# Smart Expenses | Made by Harsh Marathe | Copyright (c) 2026 Harsh Marathe | MIT License
# Rebuilds website/smart-expenses/ from the extension's dashboard.
set -e
cd "$(dirname "$0")"
mkdir -p website/smart-expenses
cp extension/dashboard/app.js extension/dashboard/assistant.js extension/dashboard/app.css extension/shared.js extension/theme.css extension/icon48.png website/smart-expenses/
sed 's#\.\./shared\.js#shared.js#; s#\.\./theme\.css#theme.css#; s#\.\./icon48\.png#icon48.png#; s#<link rel="stylesheet"#<link rel="icon" href="icon48.png"><link rel="stylesheet"#' extension/dashboard/index.html > website/smart-expenses/index.html
# Made by Harsh Marathe
