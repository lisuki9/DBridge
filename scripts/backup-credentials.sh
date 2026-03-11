#!/bin/bash
# DBridge - Credential Backup Script
# This script creates encrypted backups of your credentials

set -e

# Configuration
BACKUP_DIR="${MCP_BACKUP_DIR:-$HOME/.dbridge-backup}"
CONFIG_DIR="${MCP_CONFIG_DIR:-$HOME/.config/dbridge}"
TIMESTAMP=$(date +%Y%m%d_%H%M%S)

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

# Check if required files exist
check_files() {
    if [ ! -f "$CONFIG_DIR/master.key" ]; then
        print_error "Master key not found at $CONFIG_DIR/master.key"
        exit 1
    fi

    if [ ! -f "$CONFIG_DIR/config.db" ]; then
        print_error "Config database not found at $CONFIG_DIR/config.db"
        exit 1
    fi
}

# Create backup directory with secure permissions
create_backup_dir() {
    if [ ! -d "$BACKUP_DIR" ]; then
        mkdir -p "$BACKUP_DIR"
        chmod 700 "$BACKUP_DIR"
        print_info "Created backup directory: $BACKUP_DIR"
    fi
}

# Backup without encryption (for local use)
backup_plain() {
    print_info "Creating plain backup..."

    local backup_subdir="$BACKUP_DIR/$TIMESTAMP"
    mkdir -p "$backup_subdir"
    chmod 700 "$backup_subdir"

    cp "$CONFIG_DIR/master.key" "$backup_subdir/master.key"
    cp "$CONFIG_DIR/config.db" "$backup_subdir/config.db"

    chmod 600 "$backup_subdir/master.key"
    chmod 600 "$backup_subdir/config.db"

    print_info "Backup created at: $backup_subdir"
    print_warn "IMPORTANT: Store master.key securely! Anyone with this file can decrypt your passwords."
}

# Backup with GPG encryption
backup_encrypted() {
    print_info "Creating encrypted backup..."

    # Check if GPG is available
    if ! command -v gpg &> /dev/null; then
        print_error "GPG is not installed. Please install GPG or use plain backup."
        exit 1
    fi

    local temp_dir=$(mktemp -d)
    local backup_file="$BACKUP_DIR/dbridge-backup-$TIMESTAMP.tar.gz.gpg"

    # Copy files to temp directory
    cp "$CONFIG_DIR/master.key" "$temp_dir/"
    cp "$CONFIG_DIR/config.db" "$temp_dir/"

    # Create encrypted archive
    tar -czf - -C "$temp_dir" master.key config.db | \
        gpg --symmetric --cipher-algo AES256 -o "$backup_file"

    chmod 600 "$backup_file"

    # Cleanup temp files
    rm -rf "$temp_dir"

    print_info "Encrypted backup created: $backup_file"
    print_warn "Remember your GPG passphrase! Without it, the backup cannot be restored."
}

# Show usage
usage() {
    echo "DBridge - Credential Backup Script"
    echo ""
    echo "Usage: $0 [command]"
    echo ""
    echo "Commands:"
    echo "  backup          Create a plain backup (default)"
    echo "  backup-encrypt  Create an encrypted backup using GPG"
    echo "  list            List existing backups"
    echo "  verify          Verify backup integrity"
    echo "  help            Show this help message"
    echo ""
    echo "Environment Variables:"
    echo "  MCP_BACKUP_DIR  Backup directory (default: ~/.dbridge-backup)"
    echo "  MCP_CONFIG_DIR  Config directory (default: ~/.config/dbridge)"
}

# List existing backups
list_backups() {
    print_info "Existing backups in $BACKUP_DIR:"
    echo ""

    if [ ! -d "$BACKUP_DIR" ]; then
        print_warn "No backup directory found."
        return
    fi

    # List encrypted backups
    local encrypted_count=$(find "$BACKUP_DIR" -name "*.gpg" 2>/dev/null | wc -l)
    if [ "$encrypted_count" -gt 0 ]; then
        echo "Encrypted backups:"
        find "$BACKUP_DIR" -name "*.gpg" -exec ls -lh {} \;
        echo ""
    fi

    # List plain backups
    local plain_count=$(find "$BACKUP_DIR" -type d -name "[0-9]*" 2>/dev/null | wc -l)
    if [ "$plain_count" -gt 0 ]; then
        echo "Plain backups:"
        find "$BACKUP_DIR" -type d -name "[0-9]*" -exec ls -ld {} \;
    fi

    if [ "$encrypted_count" -eq 0 ] && [ "$plain_count" -eq 0 ]; then
        print_warn "No backups found."
    fi
}

# Verify backup integrity
verify_backup() {
    local backup_path="$1"

    if [ -z "$backup_path" ]; then
        print_error "Please specify a backup path to verify."
        echo "Usage: $0 verify <backup-path>"
        exit 1
    fi

    if [ -f "$backup_path" ] && [[ "$backup_path" == *.gpg ]]; then
        print_info "Verifying encrypted backup: $backup_path"
        if gpg --decrypt "$backup_path" 2>/dev/null | tar -tzf - > /dev/null 2>&1; then
            print_info "Backup is valid and can be decrypted."
        else
            print_error "Backup verification failed. File may be corrupted or passphrase incorrect."
            exit 1
        fi
    elif [ -d "$backup_path" ]; then
        print_info "Verifying plain backup: $backup_path"

        if [ -f "$backup_path/master.key" ] && [ -f "$backup_path/config.db" ]; then
            # Check master key format (should be 64 hex characters)
            local key_length=$(cat "$backup_path/master.key" | tr -d '\n' | wc -c)
            if [ "$key_length" -eq 64 ]; then
                print_info "Master key format is valid."
            else
                print_warn "Master key has unexpected length: $key_length (expected 64)"
            fi

            # Check database file
            if file "$backup_path/config.db" | grep -q "SQLite"; then
                print_info "Database file is valid SQLite format."
            else
                print_warn "Database file may not be valid SQLite format."
            fi

            print_info "Backup verification complete."
        else
            print_error "Backup is missing required files."
            exit 1
        fi
    else
        print_error "Backup not found: $backup_path"
        exit 1
    fi
}

# Main
main() {
    local command="${1:-backup}"

    case "$command" in
        backup)
            check_files
            create_backup_dir
            backup_plain
            ;;
        backup-encrypt)
            check_files
            create_backup_dir
            backup_encrypted
            ;;
        list)
            list_backups
            ;;
        verify)
            verify_backup "$2"
            ;;
        help|--help|-h)
            usage
            ;;
        *)
            print_error "Unknown command: $command"
            usage
            exit 1
            ;;
    esac
}

main "$@"
