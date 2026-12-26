# Contributor guidance

Follow [CONTRIBUTING.md](CONTRIBUTING.md), the existing PR checks, and the advisory
[documentation-driven development pilot](https://github.com/ashergarland/agent-tool-platform/blob/2f49714c158fc846895ea4081b7e2891c3c6b5e0/docs/documentation-driven-development.md).
The pilot adds no CI gate or approval.

Before implementing an observable behavior change, propose the
[specification](docs/capability-specification.md) delta and concrete positive and negative
acceptance examples; seek owner decisions on ambiguity. For a bug fix, capture the intended rule
and failing example first. Verify the examples and update affected documentation in the same PR.
For no observable change, explain why and identify regression evidence. Record the base, overlapping
work, evidence and gaps, and affected cross-repository owners and exact pins. Keep domain behavior
and tests here, shared mechanics with Platform, and downstream routing with the agent owner.
