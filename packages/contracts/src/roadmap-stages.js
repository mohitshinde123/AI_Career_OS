// Approved Full Stack Developer (Global) v1 stage-to-node mapping.
// Keep this list aligned with the published v1 roadmap graph; do not edit curriculum IDs here.
export const FULL_STACK_GLOBAL_V1_STAGE_NODE_IDS = Object.freeze([
  Object.freeze([
    "NODE_WEB_PLATFORM",
    "NODE_SEMANTIC_HTML",
    "NODE_RESPONSIVE_CSS",
  ]),
  Object.freeze([
    "NODE_JAVASCRIPT_CORE",
    "NODE_JAVASCRIPT_ASYNC",
    "NODE_GIT_WORKFLOW",
    "NODE_PROBLEM_SOLVING",
  ]),
  Object.freeze([
    "NODE_HTTP_API",
    "NODE_NODE_RUNTIME",
    "NODE_EXPRESS_API",
    "NODE_MONGODB_MODELING",
    "NODE_MONGOOSE",
  ]),
  Object.freeze([
    "NODE_REACT_COMPONENTS",
    "NODE_REACT_APPLICATION",
  ]),
  Object.freeze([
    "NODE_MERN_INTEGRATION",
    "NODE_SECURITY",
    "NODE_TESTING",
    "NODE_ACCESSIBILITY",
    "NODE_PERFORMANCE",
    "NODE_DEPLOYMENT",
  ]),
  Object.freeze([
    "NODE_TYPESCRIPT_OPTIONAL",
    "NODE_SYSTEM_DESIGN",
    "NODE_COMMUNICATION",
    "NODE_MERN_CAPSTONE",
    "NODE_CAPSTONE_REVIEW",
  ]),
  Object.freeze([
    "NODE_INTERVIEW_READINESS",
    "NODE_JOB_READINESS",
  ]),
]);

export const FULL_STACK_GLOBAL_V1_STAGE_IDS = Object.freeze([
  "web-foundations",
  "javascript-foundations",
  "backend-development",
  "frontend-development",
  "fullstack-engineering",
  "engineering-practice",
  "employment-preparation",
]);

export const FULL_STACK_GLOBAL_V1_STAGES = Object.freeze([
  Object.freeze({
    stageId: "web-foundations",
    title: "Understand the Web",
    description: "Learn how websites are structured and presented in a browser.",
    outcome: "Build a semantic, responsive web page and understand the browser foundations behind it.",
    nodeIds: FULL_STACK_GLOBAL_V1_STAGE_NODE_IDS[0],
  }),
  Object.freeze({
    stageId: "javascript-foundations",
    title: "Learn JavaScript",
    description: "Develop the programming foundations used throughout a full-stack application.",
    outcome: "Write JavaScript logic, handle asynchronous work, use Git and approach coding problems systematically.",
    nodeIds: FULL_STACK_GLOBAL_V1_STAGE_NODE_IDS[1],
  }),
  Object.freeze({
    stageId: "backend-development",
    title: "Build the Backend",
    description: "Learn how applications expose APIs and work with persistent data.",
    outcome: "Create server-side APIs and work with persistent application data models.",
    nodeIds: FULL_STACK_GLOBAL_V1_STAGE_NODE_IDS[2],
  }),
  Object.freeze({
    stageId: "frontend-development",
    title: "Create the Frontend",
    description: "Build interactive user interfaces with modern component architecture.",
    outcome: "Organize a frontend interface into reusable components and build a working application.",
    nodeIds: FULL_STACK_GLOBAL_V1_STAGE_NODE_IDS[3],
  }),
  Object.freeze({
    stageId: "fullstack-engineering",
    title: "Connect and Deliver",
    description: "Bring the frontend and backend together and prepare the application for real use.",
    outcome: "Integrate a full-stack application, address security and quality concerns, and deploy it.",
    nodeIds: FULL_STACK_GLOBAL_V1_STAGE_NODE_IDS[4],
  }),
  Object.freeze({
    stageId: "engineering-practice",
    title: "Demonstrate Engineering Skills",
    description: "Apply your knowledge in a substantial project and communicate your technical decisions.",
    outcome: "Demonstrate a complete project, explain its architecture and communicate engineering choices.",
    nodeIds: FULL_STACK_GLOBAL_V1_STAGE_NODE_IDS[5],
  }),
  Object.freeze({
    stageId: "employment-preparation",
    title: "Prepare for Employment",
    description: "Work on the technical and career activities represented in the published path.",
    outcome: "Prepare to explain your technical work in interviews and demonstrate job-readiness activities.",
    nodeIds: FULL_STACK_GLOBAL_V1_STAGE_NODE_IDS[6],
  }),
]);

