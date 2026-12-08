# Repository instructions for Claude

Follow [AGENTS.md](AGENTS.md), including the existing Lovable and feature constraints.

## Database architecture and governance

- MongoDB is the only database. Use an isolated local MongoDB Community replica set for development and MongoDB Atlas for production. Inspect the [canonical manifest](docs/database/schema-manifest.json), [database rules](docs/database/DATABASE_RULES.md), and existing models, fields and relationships before implementing persistence. Phase 1 documents proposals and grants no provisioning authority.
- Use only authorized collections. Reuse semantically appropriate fields and collections. Maintain one canonical Mongoose model per collection, avoid duplicate collections or models, and never bypass the model registry.
- Stop affected work and request explicit approval before creating a collection or model, adding, renaming or removing a persistent field, or changing relationships, indexes, validators or migrations. A page, action, status or report requires a justified and approved independent persistence need before it gets a collection.
- Disable uncontrolled automatic collection and index creation. Enforce the approved contract through strict Mongoose and MongoDB validation, collection-specific permissions and schema contract tests. Never execute unauthorized migrations or destructive database operations.
