Here’s the integrated list. I combined overlapping points about simplicity, complexity, abstractions, and project conventions.

## Coding standards

- Choose clear, consistent names that make code easy to understand.
- Prefer simple, readable solutions over clever ones. Build for current requirements; add flexibility or complexity when there’s a concrete need.
- Keep each function or method focused on one responsibility. Split it when doing so improves clarity or reuse.
- Add abstractions when they solve a concrete problem; avoid speculative abstractions.
- Write comments to explain intent, constraints, or non-obvious decisions. Let the code explain its mechanics.
- Remove dead and commented-out code.
- Test observable behavior and important edge cases; avoid coupling tests to implementation details.
- Validate data at system boundaries, such as user input, API requests, and data from external services.
- Handle errors consistently and where they can be understood, reported, or recovered from.
- Keep API contracts and data formats predictable.
- Apply security at the appropriate layer. Enforce authentication and authorization on the server, protect secrets, and avoid exposing sensitive data.
- Consider accessibility and usability. Use semantic HTML, support keyboard and assistive technology, and make loading, empty, and error states clear.
- Consider performance and compatibility for the environments the project supports. Avoid unnecessary work and dependencies.
- Follow the project’s conventions and use its formatter, linter, type checker, and relevant tests.
- When deviating from an established standard or project convention, briefly explain why in the review or change description. Add a code comment only when the reason needs to stay with the code.
- Keep changes focused and consistent with the surrounding project.

### Language and project conventions

- **Python:** Follow PEP 8 and the project’s Ruff configuration. Use type hints where they improve clarity.
- **JavaScript and TypeScript:** Follow the project’s formatter, linter, and type-checking rules. Use types to make invalid states harder to represent; avoid `any` unless there’s a clear reason.
- **HTML and CSS:** Follow the project’s conventions for semantic markup, accessibility, responsive layouts, and reusable styles.
- **Other languages and frameworks:** Follow their established standards and the conventions already used by the project.