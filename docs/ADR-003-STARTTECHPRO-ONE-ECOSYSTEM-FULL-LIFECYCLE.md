# ADR-003 — StartTechPro as One Full-Lifecycle IT Company-Ecosystem

**Status:** Accepted architectural direction  
**Date:** 18 December 2026  
**Scope:** Product identity, ecosystem architecture, domain integration and delivery lifecycle  
**Repository:** `Kostya513/starttechpro`  
**Branch:** `connector/architecture-foundation`

## Context

StartTechPro must not evolve as a collection of unrelated applications, service shells, technical skeletons or independent modules that users are expected to assemble themselves. Its purpose is to resolve the end-to-end need for creating digital solutions and managing them throughout their lifecycle.

The current repository contains a meaningful but incomplete project-based digital studio and customer/operations foundation. The target ecosystem is broader. This architectural direction must not be confused with a claim that all target capabilities are already implemented, integrated, verified or production-ready.

## Decision

**StartTechPro is one integrated IT company-ecosystem and one coherent operating system for digital solution delivery and management.**

Its target end-to-end capability is:

1. Understand the person's or organization's need and desired outcome.
2. Discover requirements, constraints, risks and commercial context.
3. Design the product, service, architecture and delivery plan.
4. Create the digital solution from zero or extend an existing one.
5. Build, configure and integrate software, models, services and external systems.
6. Prepare and provision the required infrastructure through authorized, verified capabilities.
7. Deploy, launch and hand over the solution.
8. Operate, monitor, support, secure and manage the solution.
9. Optimize, maintain, scale and continuously evolve it.

This lifecycle is one integrated customer and operational journey. The stages are not separate products, applications or independently owned technical skeletons.

## Architectural consequences

- All capabilities belong to StartTechPro and contribute to one end-to-end outcome.
- Web, Portal, Internal, future desktop/mobile clients and embedded interaction surfaces are role-specific entry points into the same ecosystem, not separate business systems.
- Domains remain explicit bounded contexts with authoritative data ownership. Their separation is an internal design and governance mechanism, not product fragmentation.
- Shared identity, Principal, Account, Workspace, project context, policy, audit and artifact references must be reused across capabilities; modules must not create parallel copies.
- CONNECTOR is an internal intelligence and execution capability. It interprets intent, plans, routes and coordinates approved domain capabilities, including cloud and local Computer Use. It does not replace domain ownership or become a separate product/backend.
- AI agents, APIs, infrastructure adapters, human teams and operational tools are execution resources coordinated by the ecosystem, not independent product silos.
- Customer-facing flows must hide unnecessary internal fragmentation and expose coherent progress, approvals, deliverables, operational status and verified outcomes.
- Provider neutrality and additive evolution remain mandatory. Current infrastructure dependencies may be replaced only through a separately researched and approved migration.
- No microservice decomposition is implied. Modular boundaries and contracts come first; deployment topology follows demonstrated need.

## Full-lifecycle acceptance test

A future end-to-end acceptance journey must demonstrate that one customer need can be carried through the ecosystem with traceable continuity:

`Need → Discovery → Scope/Offer → Approval → Project → Design → Build/Integrate → Infrastructure → Launch → Operate/Manage → Support/Evolve`

The journey must preserve:
- one resolved Principal and authorized Account/Workspace context;
- linked commercial, project, task, artifact and operational references;
- domain-owned state transitions and financial controls;
- explicit human approvals for critical or irreversible actions;
- security, privacy, audit and retention controls;
- verifiable evidence for completion and honest reporting of partial/failed states.

The full journey is a target acceptance criterion. It must not be marked implemented or production-ready until its stages and integrations are actually verified.

## Non-goals

This decision does not authorize:
- a rewrite of all existing applications or data;
- premature microservices or distributed infrastructure;
- new external provider connections or infrastructure resources;
- production provisioning, real billing activation or unapproved financial changes;
- treating mock execution, interfaces or documentation as operational capability;
- legal, regulatory or market-readiness claims without independent evidence.

## Relationship to other architecture

This ADR is normative for:
- `STARTTECHPRO_MASTER_ECOSYSTEM_ARCHITECTURE.md`;
- `STARTTECHPRO_CURRENT_DOMAIN_ARCHITECTURE.md`;
- `CONNECTOR_MASTER_ARCHITECTURE.md`;
- future Account/Workspace, customer lifecycle, delivery, operations and CONNECTOR implementation plans.

It does not override existing domain source-of-truth ownership, financial invariants or security release gates.

## Decision summary

**One ecosystem. One coherent customer journey. One full lifecycle. Multiple coordinated capabilities and explicit domain responsibilities — never disconnected products or skeletons.**
