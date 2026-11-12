# Published curriculum source-data boundary

The current project archive intentionally does not contain the original draft curriculum JSON payload.

The approved Full Stack Developer (Global) v1 curriculum and roadmap are already published in the configured MongoDB Atlas database. Those persisted records are authoritative for exact skill names, objectives, node/edge definitions, ordering, evidence policies and review metadata.

Do not reconstruct or replace the missing draft payload from summary documentation. Do not run the draft import or publication commands unless the original reviewed source payload is restored and its owner has explicitly authorized that operation.

The application runtime does not need the draft JSON. The read-only publication audit reads the persisted role, skill requirements and roadmap graph from the isolated test database.
