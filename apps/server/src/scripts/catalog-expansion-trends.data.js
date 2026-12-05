/**
 * TalentBridge Multi-Industry Catalog Expansion — Industries & Trend Snapshots (Pure JS)
 *
 * Covers all 8 approved Blueprint v2 industries with published, reviewed, non-expired
 * IndustryTrendSnapshot entries across `growth`, `compensation`, and `skills`.
 */

export const CATALOG_REVIEW_DATE = new Date('2026-04-01T00:00:00.000Z');
export const CATALOG_TREND_EXPIRES_AT = new Date('2027-12-31T23:59:59.000Z');
export const CATALOG_REVIEWER_ID = 'system_curriculum_reviewer';
export const CATALOG_OWNER_APPROVER_ID = 'system_curriculum_owner';

function ref(title, publisher, url, usageNotes = '') {
  return {
    title,
    publisher,
    url,
    checkedAt: CATALOG_REVIEW_DATE,
    usageNotes,
  };
}

export const CATALOG_INDUSTRIES = Object.freeze([
  {
    industryId: 'software-engineering',
    slug: 'software-engineering',
    name: 'Software Engineering',
    summary: 'Build scalable applications and shape the digital world.',
    description: 'Explore software engineering disciplines and the roles that design, build, test and maintain software systems.',
    iconKey: 'code',
    sortOrder: 10,
  },
  {
    industryId: 'data-science',
    slug: 'data-science',
    name: 'Data Science',
    summary: 'Turn data into insights and drive decisions.',
    description: 'Explore work involving data analysis, statistical methods, experimentation and data-informed decisions.',
    iconKey: 'database',
    sortOrder: 20,
  },
  {
    industryId: 'artificial-intelligence',
    slug: 'artificial-intelligence',
    name: 'Artificial Intelligence',
    summary: 'Build intelligent systems for a smarter tomorrow.',
    description: 'Explore roles focused on machine learning, intelligent systems and applied artificial intelligence.',
    iconKey: 'brain',
    sortOrder: 30,
  },
  {
    industryId: 'cybersecurity',
    slug: 'cybersecurity',
    name: 'Cybersecurity',
    summary: 'Protect systems, data and people from digital threats.',
    description: 'Explore security work across application, infrastructure, operations and risk.',
    iconKey: 'shield',
    sortOrder: 40,
  },
  {
    industryId: 'cloud-engineering',
    slug: 'cloud-engineering',
    name: 'Cloud Engineering',
    summary: 'Design and manage cloud infrastructure and services.',
    description: 'Explore the engineering of cloud platforms, infrastructure, reliability and services.',
    iconKey: 'cloud',
    sortOrder: 50,
  },
  {
    industryId: 'devops',
    slug: 'devops',
    name: 'DevOps',
    summary: 'Bridge development and operations for faster delivery.',
    description: 'Explore practices and roles that connect software delivery, automation and operational reliability.',
    iconKey: 'infinity',
    sortOrder: 60,
  },
  {
    industryId: 'product-management',
    slug: 'product-management',
    name: 'Product Management',
    summary: 'Turn ideas into products that create value.',
    description: 'Explore work involving product discovery, prioritization, strategy and cross-functional delivery.',
    iconKey: 'product',
    sortOrder: 70,
  },
  {
    industryId: 'ui-ux-design',
    slug: 'ui-ux-design',
    name: 'UI/UX Design',
    summary: 'Create seamless and meaningful user experiences.',
    description: 'Explore user research, interaction design, visual design, accessibility and design systems.',
    iconKey: 'design',
    sortOrder: 80,
  },
]);

export const CATALOG_INDUSTRY_TRENDS = Object.freeze([
  // 1. Software Engineering
  {
    industryId: 'software-engineering',
    trendType: 'growth',
    title: 'Sustained demand for production-ready web & backend engineers',
    summary: 'Organizations prioritize engineers who can deliver observable APIs, resilient web interfaces, and automated test suites rather than isolated prototypes.',
    sourceReferences: [ref('Occupational Outlook: Software Developers', 'U.S. Bureau of Labor Statistics', 'https://www.bls.gov/ooh/computer-and-information-technology/software-developers.htm')],
  },
  {
    industryId: 'software-engineering',
    trendType: 'compensation',
    title: 'Strongest salary progression ties to systems ownership and scale',
    summary: 'Compensation differentiates sharply once engineers demonstrate end-to-end ownership across database design, security boundaries, and production debugging.',
    sourceReferences: [ref('Stack Overflow Developer Survey', 'Stack Overflow', 'https://survey.stackoverflow.co/')],
  },
  {
    industryId: 'software-engineering',
    trendType: 'skills',
    title: 'Core hiring bar: Type-safe APIs, React performance, SQL/NoSQL modeling',
    summary: 'Hiring loops increasingly test async debugging, accessibility, schema validation, caching strategies, and deterministic CI test coverage.',
    sourceReferences: [ref('MDN Web Docs Engineering Guides', 'Mozilla', 'https://developer.mozilla.org/en-US/docs/Learn')],
  },

  // 2. Data Science
  {
    industryId: 'data-science',
    trendType: 'growth',
    title: 'Decision intelligence and experimentation expand across digital teams',
    summary: 'Product, finance, and operations teams rely on data scientists and analysts to quantify funnel friction, design A/B tests, and build trustworthy metrics layers.',
    sourceReferences: [ref('Occupational Outlook: Data Scientists', 'U.S. Bureau of Labor Statistics', 'https://www.bls.gov/ooh/math/data-scientists.htm')],
  },
  {
    industryId: 'data-science',
    trendType: 'compensation',
    title: 'Causal inference and production analytics command premium bands',
    summary: 'Professionals who pair SQL and Python rigor with business framing and experiment design advance faster than dashboard-only generalists.',
    sourceReferences: [ref('Data & Analytics Role Benchmarks', 'O*NET OnLine', 'https://www.onetonline.org/link/summary/15-2051.00')],
  },
  {
    industryId: 'data-science',
    trendType: 'skills',
    title: 'Modern analytics stack centers on SQL, Python, statistics & BI storytelling',
    summary: 'Window functions, pandas/NumPy pipelines, hypothesis testing, data quality checks, and executive visualization remain the highest-signal portfolio proof.',
    sourceReferences: [ref('pandas Documentation', 'PyData', 'https://pandas.pydata.org/docs/')],
  },

  // 3. Artificial Intelligence
  {
    industryId: 'artificial-intelligence',
    trendType: 'growth',
    title: 'Applied AI engineering accelerates from research labs into enterprise products',
    summary: 'Teams need engineers who can evaluate models rigorously, ground LLM workflows with retrieval, and monitor latency, cost, and hallucination guardrails in production.',
    sourceReferences: [ref('AI Index Report', 'Stanford HAI', 'https://aiindex.stanford.edu/')],
  },
  {
    industryId: 'artificial-intelligence',
    trendType: 'compensation',
    title: 'End-to-end ML & LLM systems engineers lead technical pay bands',
    summary: 'Combining classical ML fundamentals, PyTorch/deep learning fluency, and MLOps deployment discipline unlocks senior-track compensation early.',
    sourceReferences: [ref('Machine Learning Engineering Benchmarks', 'O*NET OnLine', 'https://www.onetonline.org/link/summary/15-2051.01')],
  },
  {
    industryId: 'artificial-intelligence',
    trendType: 'skills',
    title: 'Evaluation harnesses, RAG architecture, and MLOps separate practitioners',
    summary: 'Employers evaluate feature pipelines, PyTorch training loops, retrieval evaluation metrics, prompt/tool safety, and reproducible model serving.',
    sourceReferences: [ref('PyTorch Official Documentation', 'PyTorch Foundation', 'https://pytorch.org/docs/stable/index.html')],
  },

  // 4. Cybersecurity
  {
    industryId: 'cybersecurity',
    trendType: 'growth',
    title: 'Cloud, identity, and supply-chain threats sustain acute talent demand',
    summary: 'Security operations centers and product security teams continuously hire analysts able to triage SIEM alerts, model threats, and harden web and cloud surfaces.',
    sourceReferences: [ref('Occupational Outlook: Information Security Analysts', 'U.S. Bureau of Labor Statistics', 'https://www.bls.gov/ooh/computer-and-information-technology/information-security-analysts.htm')],
  },
  {
    industryId: 'cybersecurity',
    trendType: 'compensation',
    title: 'Hands-on detection engineering and incident response drive rapid growth',
    summary: 'Analysts who move beyond checklist compliance into live log triage, vulnerability validation, and automated containment see strong compensation growth.',
    sourceReferences: [ref('NICE Workforce Framework for Cybersecurity', 'NIST', 'https://www.nist.gov/itl/applied-cybersecurity/nice')],
  },
  {
    industryId: 'cybersecurity',
    trendType: 'skills',
    title: 'OWASP Top 10, SIEM triage, IAM hardening, and incident playbooks lead',
    summary: 'Hiring panels test TCP/IP packet literacy, Linux/IAM least privilege, threat modeling, vulnerability prioritization, and structured incident postmortems.',
    sourceReferences: [ref('OWASP Top Ten Web Security Risks', 'OWASP Foundation', 'https://owasp.org/www-project-top-ten/')],
  },

  // 5. Cloud Engineering
  {
    industryId: 'cloud-engineering',
    trendType: 'growth',
    title: 'Multi-region reliability and FinOps governance reshape cloud engineering',
    summary: 'Enterprises standardize on infrastructure-as-code, zero-trust cloud networking, and cost-aware resilient architectures across managed cloud services.',
    sourceReferences: [ref('AWS Well-Architected Framework', 'Amazon Web Services', 'https://docs.aws.amazon.com/wellarchitected/latest/framework/welcome.html')],
  },
  {
    industryId: 'cloud-engineering',
    trendType: 'compensation',
    title: 'IaC, networking, and security-first cloud architects earn top tiers',
    summary: 'Demonstrating reproducible Terraform modules, VPC isolation, IAM boundary design, and disaster-recovery drills translates directly into stronger offers.',
    sourceReferences: [ref('Cloud Architecture Benchmarks', 'O*NET OnLine', 'https://www.onetonline.org/link/summary/15-1241.00')],
  },
  {
    industryId: 'cloud-engineering',
    trendType: 'skills',
    title: 'Terraform, IAM, VPC networking, serverless & FinOps dominate interviews',
    summary: 'Practical labs showing automated provisioning, least-privilege policies, encrypted storage, and multi-AZ failover outperform theory-only certifications.',
    sourceReferences: [ref('Terraform Documentation', 'HashiCorp', 'https://developer.hashicorp.com/terraform/docs')],
  },

  // 6. DevOps
  {
    industryId: 'devops',
    trendType: 'growth',
    title: 'Platform engineering and DORA metrics drive modern DevOps hiring',
    summary: 'High-performing engineering teams rely on DevOps engineers to cut deployment lead time, automate CI/CD quality gates, and maintain strict SLO reliability.',
    sourceReferences: [ref('DORA Accelerate State of DevOps', 'DORA Research', 'https://dora.dev/')],
  },
  {
    industryId: 'devops',
    trendType: 'compensation',
    title: 'Kubernetes, observability, and incident automation reward senior fluency',
    summary: 'Engineers who combine container orchestration, OpenTelemetry observability, and automated rollback pipelines command high-impact SRE and platform roles.',
    sourceReferences: [ref('CNCF Cloud Native Landscape', 'Cloud Native Computing Foundation', 'https://landscape.cncf.io/')],
  },
  {
    industryId: 'devops',
    trendType: 'skills',
    title: 'Linux, Docker, Kubernetes, CI/CD, and SLO observability are core',
    summary: 'Production portfolios emphasize reproducible Docker builds, declarative Kubernetes deployments, GitHub Actions pipelines, and Prometheus/Grafana alerting.',
    sourceReferences: [ref('Kubernetes Official Documentation', 'Kubernetes', 'https://kubernetes.io/docs/home/')],
  },

  // 7. Product Management
  {
    industryId: 'product-management',
    trendType: 'growth',
    title: 'Evidence-driven and AI-literate product managers lead cross-functional teams',
    summary: 'Companies prioritize PMs who validate user problems quickly, define clear success metrics, and ship iterative bets with engineering and design partners.',
    sourceReferences: [ref('Product Management Career Framework', 'O*NET OnLine', 'https://www.onetonline.org/link/summary/11-2021.00')],
  },
  {
    industryId: 'product-management',
    trendType: 'compensation',
    title: 'Outcome ownership and metric literacy accelerate PM progression',
    summary: 'PMs who connect discovery insights to retention, activation, and monetization outcomes advance fastest into senior and group product leadership.',
    sourceReferences: [ref('SVPG Product Operating Model', 'Silicon Valley Product Group', 'https://www.svpg.com/articles/')],
  },
  {
    industryId: 'product-management',
    trendType: 'skills',
    title: 'Discovery, PRDs, SQL analytics, prioritization & GTM execution matter most',
    summary: 'Strong PM portfolios showcase crisp problem framing, structured trade-off matrices, experiment readouts, and cross-functional launch retrospectives.',
    sourceReferences: [ref('Atlassian Product Management Guide', 'Atlassian', 'https://www.atlassian.com/agile/product-management')],
  },

  // 8. UI/UX Design
  {
    industryId: 'ui-ux-design',
    trendType: 'growth',
    title: 'Design systems, accessibility, and product thinking anchor UX hiring',
    summary: 'Modern product organizations seek designers who bridge qualitative user research with scalable component libraries and WCAG-compliant interaction flows.',
    sourceReferences: [ref('Occupational Outlook: Web & Digital Interface Designers', 'U.S. Bureau of Labor Statistics', 'https://www.bls.gov/ooh/computer-and-information-technology/web-developers.htm')],
  },
  {
    industryId: 'ui-ux-design',
    trendType: 'compensation',
    title: 'Systems-level product designers command parity with engineering peers',
    summary: 'Designers who demonstrate measurable usability gains, design-token systems, and smooth engineer handoff reach senior product design bands rapidly.',
    sourceReferences: [ref('Nielsen Norman Group UX Research Guides', 'Nielsen Norman Group', 'https://www.nngroup.com/articles/')],
  },
  {
    industryId: 'ui-ux-design',
    trendType: 'skills',
    title: 'Figma systems, user research, prototyping, and WCAG 2.2 AA lead requirements',
    summary: 'Portfolios are judged on problem framing, usability test evidence, interaction micro-states, accessible contrast/keyboard flows, and reusable component specs.',
    sourceReferences: [ref('WCAG 2.2 Accessibility Guidelines', 'W3C WAI', 'https://www.w3.org/WAI/standards-guidelines/wcag/')],
  },
]);
