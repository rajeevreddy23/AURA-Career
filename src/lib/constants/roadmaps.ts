import type React from 'react';
import { Shield, Cpu, Globe, Terminal, Briefcase } from 'lucide-react';

export interface RoadmapNode {
  id: string;
  courseId: string;
  title: string;
  duration: string;
  description: string;
  concepts: string[];
}

export interface RoadmapDefinition {
  id: string;
  title: string;
  category: 'Software' | 'AI' | 'Cloud' | 'Security' | 'FinTech' | 'Data';
  description: string;
  duration: string;
  salaryRange: string;
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  icon: React.ElementType;
  nodes: RoadmapNode[];
}

export const CAREER_ROADMAPS: RoadmapDefinition[] = [
  {
    id: 'fullstack-engineer',
    title: 'Full-Stack Software Engineer',
    category: 'Software',
    description: 'Master end-to-end modern application engineering from Python & TypeScript to Next.js App Router, PostgreSQL, and AWS deployment.',
    duration: '6 Months',
    salaryRange: '$95k – $165k / yr',
    difficulty: 'Beginner',
    icon: Globe,
    nodes: [
      {
        id: 'fs-1',
        courseId: '1',
        title: 'Complete Python Programming & Concurrency',
        duration: '4 weeks',
        description: 'Master memory models, OOP, dunder methods, generators, and AsyncIO event loops.',
        concepts: ['Dynamic arrays & slicing', 'Classes & encapsulation', 'Iterators & generators', 'AsyncIO concurrency'],
      },
      {
        id: 'fs-2',
        courseId: '3',
        title: 'Full-Stack Web Development & Next.js',
        duration: '6 weeks',
        description: 'React 19, Server Components, Zod validation, and ACID relational transactions.',
        concepts: ['TypeScript generics', 'Server Components', 'REST & Route Handlers', 'ACID transactions'],
      },
      {
        id: 'fs-3',
        courseId: '8',
        title: 'Cloud Architecture & AWS Infrastructure',
        duration: '4 weeks',
        description: 'Deploy resilient multi-AZ VPCs, Lambda serverless functions, and IAM policies.',
        concepts: ['VPC Subnets & NAT', 'Auto Scaling & ALB', 'Lambda & SQS pipelines', 'IAM least privilege'],
      },
      {
        id: 'fs-4',
        courseId: '5',
        title: 'Cybersecurity Fundamentals & Defense',
        duration: '3 weeks',
        description: 'OWASP Top 10 defenses, parameterized SQL queries, bcrypt hashing, and incident triage.',
        concepts: ['TCP Handshake & SYN flood', 'Password hashing & salts', 'SQLi & XSS prevention', 'NIST IR framework'],
      },
    ],
  },
  {
    id: 'ai-ml-engineer',
    title: 'AI & Machine Learning Engineer',
    category: 'AI',
    description: 'Build production neural networks, Transformer self-attention mechanisms, and LoRA parameter-efficient LLM adaptations.',
    duration: '8 Months',
    salaryRange: '$120k – $210k / yr',
    difficulty: 'Intermediate',
    icon: Cpu,
    nodes: [
      {
        id: 'ai-1',
        courseId: '7',
        title: 'Calculus & Linear Algebra Foundations',
        duration: '4 weeks',
        description: 'Gradients, Jacobian matrices, eigenvalues, SVD, and PCA dimensionality reduction.',
        concepts: ['Gradient vectors & ascent', 'Matrix transformations', 'Eigen decomposition', 'SVD & PCA energy'],
      },
      {
        id: 'ai-2',
        courseId: '4',
        title: 'Data Science & Applied Analytics',
        duration: '4 weeks',
        description: 'Pandas vectorized aggregations, A/B hypothesis testing, and Scikit-Learn pipelines.',
        concepts: ['Vectorized GroupBy', 'Two-sample t-tests', 'Random Forests & ROC-AUC', 'KPI storytelling'],
      },
      {
        id: 'ai-3',
        courseId: '2',
        title: 'Deep Learning & Neural Networks',
        duration: '6 weeks',
        description: 'Perceptrons, backpropagation automatic differentiation, CNNs, and Adam optimization.',
        concepts: ['ReLU & Softmax loss', 'Chain rule autograd', '2D convolutions & pooling', 'Adam training loop'],
      },
      {
        id: 'ai-4',
        courseId: '11',
        title: 'Natural Language Processing & Transformers',
        duration: '6 weeks',
        description: 'Vector embeddings, Multi-Head Self-Attention, BERT, and LoRA PEFT adaptation.',
        concepts: ['Cosine similarity', 'Scaled Dot-Product Attention', 'Masked LM context', 'LoRA parameter reduction'],
      },
    ],
  },
  {
    id: 'cloud-devops-architect',
    title: 'Cloud & DevOps Solutions Architect',
    category: 'Cloud',
    description: 'Architect multi-region fault-tolerant distributed clouds with Kubernetes container orchestration and automated CI/CD pipelines.',
    duration: '6 Months',
    salaryRange: '$115k – $185k / yr',
    difficulty: 'Advanced',
    icon: Terminal,
    nodes: [
      {
        id: 'cloud-1',
        courseId: '1',
        title: 'Python Scripting & Automation',
        duration: '4 weeks',
        description: 'Automate cloud provisioning, CLI tools, and background worker queues.',
        concepts: ['Process automation', 'CLI toolkits', 'Socket networking', 'Async worker tasks'],
      },
      {
        id: 'cloud-2',
        courseId: '8',
        title: 'Cloud Computing & AWS Architecture',
        duration: '6 weeks',
        description: 'Multi-AZ VPCs, S3 object storage policies, CloudFront CDN, and DynamoDB.',
        concepts: ['Multi-AZ Resiliency', 'ECS & EKS Containerization', 'CloudWatch Telemetry', 'Terraform IaC'],
      },
      {
        id: 'cloud-3',
        courseId: '5',
        title: 'Cloud Security & Zero-Trust Governance',
        duration: '4 weeks',
        description: 'Zero-trust network architecture, mutual TLS, automated vulnerability patching, and compliance.',
        concepts: ['Zero-Trust IAM', 'mTLS encryption', 'WAF rate limiting', 'Automated security pipelines'],
      },
    ],
  },
  {
    id: 'fintech-strategist',
    title: 'FinTech Strategist & Quantitative Modeler',
    category: 'FinTech',
    description: 'Bridge software engineering with 3-statement financial modeling, Black-Scholes options math, and algorithmic trading.',
    duration: '5 Months',
    salaryRange: '$110k – $190k / yr',
    difficulty: 'Intermediate',
    icon: Briefcase,
    nodes: [
      {
        id: 'fin-1',
        courseId: '6',
        title: 'Business Strategy & Platform Economics',
        duration: '3 weeks',
        description: "Porter's 5 Forces, SaaS LTV:CAC unit economics, OKR design, and DCF valuation modeling.",
        concepts: ["Porter's Five Forces", 'LTV:CAC & Payback', 'Measurable OKRs', 'Discounted Cash Flow'],
      },
      {
        id: 'fin-2',
        courseId: '10',
        title: 'Financial Modeling & Quantitative Valuation',
        duration: '5 weeks',
        description: '3-statement model linkages, CAPM beta, Black-Scholes options pricing, and LBO sponsor returns.',
        concepts: ['3-statement integration', 'Sharpe ratio & CAPM', 'Black-Scholes & Greeks', 'LBO 5-year IRR'],
      },
      {
        id: 'fin-3',
        courseId: '4',
        title: 'Data Science & Statistical Modeling',
        duration: '4 weeks',
        description: 'Quantitative modeling, time-series forecasting, and automated executive reporting.',
        concepts: ['Pandas aggregation', 'Time-series forecasting', 'Predictive modeling', 'Executive KPIs'],
      },
    ],
  },
  {
    id: 'cybersecurity-analyst',
    title: 'Cybersecurity Analyst & Threat Hunter',
    category: 'Security',
    description: 'Defend enterprise infrastructure with reverse engineering, cryptographic encryption, intrusion detection, and incident triage.',
    duration: '6 Months',
    salaryRange: '$105k – $175k / yr',
    difficulty: 'Intermediate',
    icon: Shield,
    nodes: [
      {
        id: 'sec-1',
        courseId: '5',
        title: 'Cybersecurity Fundamentals & Network Defense',
        duration: '5 weeks',
        description: 'Network packet analysis, firewalls, cryptographic ciphers, and threat modeling.',
        concepts: ['TCP/IP deep inspection', 'Public Key Infrastructure', 'Firewall rules', 'Threat modeling'],
      },
      {
        id: 'sec-2',
        courseId: '1',
        title: 'Python for Security Automation & Forensics',
        duration: '4 weeks',
        description: 'Build log parsers, packet sniffers, and automated security incident response scripts.',
        concepts: ['Scapy packet crafting', 'Log forensic parsing', 'Automated scanning', 'Memory triage'],
      },
      {
        id: 'sec-3',
        courseId: '8',
        title: 'Cloud Security Architecture',
        duration: '4 weeks',
        description: 'AWS GuardDuty, CloudTrail audit logs, least-privilege RBAC, and container sandbox isolation.',
        concepts: ['Audit logging', 'RBAC policies', 'Vulnerability scanning', 'Incident mitigation'],
      },
    ],
  },
];
