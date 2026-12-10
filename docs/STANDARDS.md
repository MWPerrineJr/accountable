## Coding guidelines

- Choose clear, consistent names that make code easy to understand.
- Prefer simple, readable solutions over clever ones.
- Avoid overengineering: build for current requirements, and add flexibility or complexity only when there’s a concrete need.
- Keep each function or method focused on one responsibility. Split it when doing so improves clarity or reuse.
- Add abstractions when they solve a concrete problem; avoid speculative abstraction.
- Write comments to explain intent, constraints, or non-obvious decisions. Let the code explain its mechanics.
- Remove dead and commented-out code.
- Test observable behavior and important edge cases; avoid coupling tests to internal implementation details.
- Handle errors explicitly and close to where they can be understood or acted on.
- Keep dependencies and complexity to what the project needs.
- Follow the project’s established conventions and enforce them with formatters, linters, and type checks where available.
- When deviating from an established standard or project convention, briefly explain why in the code review or change description. Add a code comment only when the reason needs to stay with the code.
- Protect secrets and sensitive data; don’t hardcode credentials or expose them in logs.
- Follow existing project conventions unless there’s a clear reason to change them, and keep changes focused.

### Language-specific conventions

- **Python:** Follow PEP 8 and the project’s Ruff configuration; use type hints where they improve clarity.
- **TypeScript:** Follow the project’s formatter and lint rules; use the type system to make invalid states harder to represent, and avoid `any` unless there’s a clear reason.