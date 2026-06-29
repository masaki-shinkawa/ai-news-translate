<!-- HARNESS:BEGIN MANAGED -->
# Harness Instructions

Use `./scripts/verify.sh` as the standard verification entrypoint before reporting implementation work as complete.

Respect the ownership boundary in this file:
- The managed block is maintained by the Harness Template.
- The local block is project-owned and may contain repository-specific instructions.

Before risky operations such as destructive file changes, network transfer, or external service mutation, explain the concrete command and confirm the intended scope with the user.
<!-- HARNESS:END MANAGED -->

<!-- HARNESS:BEGIN LOCAL -->
<!-- Project-specific instructions go here. -->
<!-- HARNESS:END LOCAL -->
