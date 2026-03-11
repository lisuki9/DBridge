#!/bin/bash
# DBridge - Credential Restore Script
# This script restores credentials from backup

set -e

# Configuration
BACKUP_DIR="${MCP_BACKUP_DIR:-$HOME/.dbridge-backup}"
CONFIG_DIR="${MCP_CONFIG_DIR:-$HOME/.config/dbridge}"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

print_info() {
    echo -e "${GREEN}[INFO]${NC} $1"
}

print_warn() {
    echo -e "${YELLOW}[WARN]${NC} $1"
}

print_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

# Restore from encrypted backup
restore_encrypted() {
    local backup_file="$1"

    if [ ! -f "$backup_file" ]; then
        print_error "Backup file not found: $backup_file"
        exit 1
    fi

    print_info "Restoring from encrypted backup: $backup_file"

    # Check if GPG is available
    if ! command -v gpg &> /dev/null; then
        print_error "GPG is not installed. Please install GPG."
        exit 1
    fi

    # Create temp directory
    local temp_dir=$(mktemp -d)

    # Decrypt and extract
    if ! gpg --decrypt "$backup_file" 2>/dev/null | tar -xzf - -C "$temp_dir"; then
        print_error "Failed to decrypt backup. Check your passphrase."
        rm -rf "$temp_dir"
        exit 1
    fi

    # Verify extracted files
    if [ ! -f "$temp_dir/master.key" ] || [ ! -f "$temp_dir/config.db" ]; then
        print_error "Backup is missing required files."
        rm -rf "$temp_dir"
        exit 1
    fi

    # Backup existing files if they exist
    if [ -f "$CONFIG_DIR/master.key" ] || [ -f "$CONFIG_DIR/config.db" ]; then
        print_warn "Existing configuration found. Creating backup..."
        local timestamp=$(date +%Y%m%d_%H%M%S)
        mkdir -p "$CONFIG_DIR/backup-$timestamp"
        [ -f "$CONFIG_DIR/master.key" ] && mv "$CONFIG_DIR/master.key" "$CONFIG_DIR/backup-$timestamp/"
        [ -f "$CONFIG_DIR/config.db" ] && mv "$CONFIG_DIR/config.db" "$CONFIG_DIR/backup-$timestamp/"
        print_info "Existing config backed up to: $CONFIG_DIR/backup-$timestamp"
    fi

    # Create config directory
    mkdir -p "$CONFIG_DIR"
    chmod 700 "$CONFIG_DIR"

    # Restore files
    cp "$temp_dir/master.key" "$CONFIG_DIR/"
    cp "$temp_dir/config.db" "$CONFIG_DIR/"

    chmod 600 "$CONFIG_DIR/master.key"
    chmod 600 "$CONFIG_DIR/config.db"

    # Cleanup
    rm -rf "$temp_dir"

    print_info "Credentials restored successfully to: $CONFIG_DIR"
}

# Restore from plain backup
restore_plain() {
    local backup_dir="$1"

    if [ ! -d "$backup_dir" ]; then
        print_error "Backup directory not found: $backup_dir"
        exit 1
    fi

    print_info "Restoring from plain backup: $backup_dir"

    # Verify backup files
    if [ ! -f "$backup_dir/master.key" ] || [ ! -f "$backup_dir/config.db" ]; then
        print_error "Backup is missing required files."
        exit 1
    fi

    # Backup existing files if they exist
    if [ -f "$CONFIG_DIR/master.key" ] || [ -f "$CONFIG_DIR/config.db" ]; then
        print_warn "Existing configuration found. Creating backup..."
        local timestamp=$(date +%Y%m%d_%H%M%S)
        mkdir -p "$CONFIG_DIR/backup-$timestamp"
        [ -f "$CONFIG_DIR/master.key" ] && mv "$CONFIG_DIR/master.key" "$CONFIG_DIR/backup-$timestamp/"
        [ -f "$CONFIG_DIR/config.db" ] && mv "$CONFIG_DIR/config.db" "$CONFIG_DIR/backup-$timestamp/"
        print_info "Existing config backed up to: $CONFIG_DIR/backup-$timestamp"
    fi

    # Create config directory
    mkdir -p "$CONFIG_DIR"
    chmod 700 "$CONFIG_DIR"

    # Restore files
    cp "$backup_dir/master.key" "$CONFIG_DIR/"
    cp "$backup_dir/config.db" "$CONFIG_DIR/"

    chmod 600 "$CONFIG_DIR/master.key"
    chmod 600 "$CONFIG_DIR/config.db"

    print_info "Credentials restored successfully to: $CONFIG_DIR"
}

# Show usage
usage() {
    echo "DBridge - Credential Restore Script"
    echo ""
    echo "Usage: $0 <backup-path>"
    echo ""
    echo "Arguments:"
    echo "  backup-path     Path to backup file (.gpg) or directory"
    echo ""
    echo "Examples:"
    echo "  $0 ~/.dbridge-backup/dbridge-backup-20260215.tar.gz.gpg"
    echo "  $0 ~/.dbridge-backup/20260215_120000"
    echo ""
    echo "Environment Variables:"
    echo "  MCP_CONFIG_DIR  Config directory (default: ~/.config/dbridge)"
}

# Main
main() {
    local backup_path="$1"

    if [ -z "$backup_path" ] || [ "$backup_path" = "help" ] || [ "$backup_path" = "--help" ]; then
        usage
        exit 0
    fi

    # Determine backup type and restore
    if [ -f "$backup_path" ] && [[ "$backup_path" == *.gpg ]]; then
        restore_encrypted "$backup_path"
    elif [ -d "$backup_path" ]; then
        restore_plain "$backup_path"
    else
        print_error "Invalid backup path: $backup_path"
        print_error "Expected .gpg file or directory containing master.key and config.db"
        exit 1
    fi
}

main "$@"
