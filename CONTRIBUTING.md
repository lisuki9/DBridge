# Contributing to DBridge

Thank you for your interest in contributing! This document provides guidelines for contributing to the project.

## Development Setup

```bash
# Clone the repository
git clone https://github.com/lisuki9/DBridge.git
cd DBridge

# Install dependencies (this repo uses npm workspaces; run from repo root)
npm install

# Build the Node.js MCP server (CLI + MCP server)
npm run build:node

# Build the Electron app (optional)
npm run build:electron
```

## Running Tests

```bash
# Run all tests
npm test

# Typecheck (node + electron)
npm run typecheck

# Lint
npm run lint

# Format check
npm run format:check

# Run tests with coverage
cd node && npm run test:coverage
```

## Code Style

- Use TypeScript for all new code
- Follow existing code patterns and naming conventions
- Add JSDoc comments for public APIs
- Use meaningful variable and function names

## Pull Request Process

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Make your changes
4. Run tests to ensure they pass
5. Commit your changes (`git commit -m 'Add amazing feature'`)
6. Push to the branch (`git push origin feature/amazing-feature`)
7. Open a Pull Request

## Commit Messages

Use clear, descriptive commit messages:

- `feat:` for new features
- `fix:` for bug fixes
- `docs:` for documentation changes
- `refactor:` for code refactoring
- `test:` for adding tests
- `chore:` for maintenance tasks

## Security

If you discover a security vulnerability, please do NOT open a public issue. Instead, email the maintainers directly.

## License

By contributing, you agree that your contributions will be licensed under the MIT License.
