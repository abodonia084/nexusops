export type Environment = 'DEV' | 'SIT' | 'UAT' | 'PROD';

export type ServerStatus = 'Healthy' | 'Warning' | 'Critical' | 'Offline';

export interface Server {
  id: string;
  name: string;
  description: string;
  hostname: string;
  ipAddress: string;
  sshPort: number;
  sshUsername: string;
  sshKey?: string;  // never returned by API — present only in mock/form context
  environment: Environment;
  tags: string[];
  status: ServerStatus;
  metrics: {
    cpu: number;
    ram: number;
    disk: number;
    loadAverage?: [number, number, number];  // not in DB — populated by future metrics agent
    uptime: string;
    dockerStatus: 'Running' | 'Stopped' | 'Not Installed';
  };
}

export type ApplicationType =
  | 'React'
  | 'Angular'
  | 'FastAPI'
  | 'Flask'
  | 'NodeJS'
  | 'Spring Boot'
  | 'Generic Docker';

export interface Application {
  id: string;
  name: string;
  description: string;
  repositoryUrl: string;
  applicationType: ApplicationType;
  defaultBranch: string;
  dockerfileLocation: string;
  buildCommand: string;
  startCommand: string;
  healthCheckUrl: string;
  publishedPort?: number | null;
  containerPort?: number | null;
  tags: string[];
  environments: Environment[];
  servers: string[]; // Server IDs
}

export type DeploymentStatus =
  | 'Pending'
  | 'Running'
  | 'Success'
  | 'Failed'
  | 'Rolled Back';

export interface Deployment {
  id: string;
  applicationId: string;
  applicationName: string;
  serverName: string;
  serverId: string;
  environment: Environment;
  gitRefType: 'branch' | 'commit' | 'tag' | 'rollback';
  gitRefValue: string;
  commitHash: string;
  commitMessage: string;
  author: string;
  timestamp: string;
  status: DeploymentStatus;
  durationMs: number;
  deployedBy: string;
}

export interface Container {
  id: string;
  serverId: string;
  serverName: string;
  name: string;
  image: string;
  status: 'running' | 'stopped' | 'restarting';
  uptime: string;
  ports: string;
  cpuPercent: number;
  memoryUsage: string;
}

export interface DockerImage {
  id: string;
  repository: string;
  tag: string;
  size: string;
  created: string;
}

export interface DockerVolume {
  name: string;
  driver: string;
  scope: string;
  size: string;
}

export interface DockerNetwork {
  name: string;
  driver: string;
  scope: string;
  subnet: string;
}

export type VariableType = 'Normal' | 'Secret';

export interface EnvVariable {
  id: string;
  applicationId: string;
  environment: Environment;
  key: string;
  value: string;
  type: VariableType;
  isEncrypted: boolean;
}

export interface AuditLog {
  id: string;
  userId: string;
  username: string;
  role: string;
  action: string;
  resource: string;
  details: string;
  timestamp: string;
  ipAddress: string;
}

export interface AlertRule {
  id: string;
  name: string;
  metric: 'CPU' | 'RAM' | 'Disk' | 'Latency' | 'FailureRate';
  threshold: number;
  comparison: 'greater_than' | 'less_than';
  durationMinutes: number;
  channels: ('email' | 'teams' | 'slack')[];
  isEnabled: boolean;
}

export interface AlertIncident {
  id: string;
  ruleName: string;
  severity: 'Warning' | 'Critical';
  resource: string;
  message: string;
  createdAt: string;
  isResolved: boolean;
  resolvedAt?: string;
}

export interface BackupItem {
  id: string;
  applicationId?: string;
  applicationName?: string;
  databaseName?: string;
  type: 'Application' | 'Database';
  size: string;
  status: 'Success' | 'Failed' | 'In Progress';
  createdAt: string;
  triggeredBy: string;
}

export type UserRole = 'Admin' | 'DevOps' | 'Developer' | 'Viewer';

export interface User {
  id: string;
  username: string;
  email: string;
  role: UserRole;
  isActive: boolean;
}
