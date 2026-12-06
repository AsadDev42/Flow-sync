import { installLocalSampleWorkspace } from './local';
import { DEMO_USER } from './localData';

export const workloadPresets = {
  300: { projects: 24, tasks: 240, channels: 12, messages: 900 },
  800: { projects: 48, tasks: 480, channels: 16, messages: 2400 },
  1000: { projects: 60, tasks: 600, channels: 20, messages: 3000 },
  2000: { projects: 120, tasks: 1200, channels: 24, messages: 6000 },
} as const;

export type WorkloadSize = keyof typeof workloadPresets;
export const workloadSizes: WorkloadSize[] = [300, 800, 1000, 2000];

const departments = ['Platform', 'Design', 'Operations', 'Support', 'Growth', 'Research', 'Finance', 'People'];
const teamChannels = ['general', 'release-war-room', 'design-critique', 'support-triage', 'roadmap',
  'incident-review', 'customer-onboarding', 'mobile-qa', 'platform', 'design', 'operations', 'support',
  'growth', 'research', 'finance', 'people', 'release-notes', 'accessibility', 'async-standup',
  'product-feedback', 'api-reliability', 'knowledge-base', 'security-review', 'community'];
const firstNames = ['Mira', 'Rowan', 'Nadia', 'Kenji', 'Leila', 'Mateo', 'Yuna', 'Avery', 'Sonia', 'Eli', 'Amina', 'Ravi', 'Elena', 'Zoe', 'Daria', 'Noor'];
const surnames = ['Vale', 'Reed', 'Sen', 'Sato', 'Costa', 'Yilmaz', 'Silva', 'Navarro', 'Cole', 'Rivera', 'Quinn', 'Lin', 'Ghosh', 'West', 'Ng', 'Wells'];
const phases = ['Discovery', 'Prototype', 'Pilot', 'Rollout', 'Stabilisation', 'Review'];
const initiatives = ['Atlas Launch', 'Harbor Onboarding', 'Orchard Mobile', 'Lumen Accessibility',
  'Summit Reporting', 'Juniper Help Center', 'Orbit Billing', 'Ember Incident Response'];
const taskPatterns = ['Review onboarding checklist', 'Triage dashboard regressions', 'Draft handoff notes',
  'Validate permissions matrix', 'Verify offline retries', 'Update QA runbook', 'Check keyboard navigation',
  'Prepare demo walkthrough', 'Compare baseline metrics', 'Polish empty states'];
const taskStates = ['To Do', 'In Progress', 'In Review', 'Done', 'Done'];
const priorities = ['Low', 'Medium', 'High', 'Urgent'];
const messages = [
  'Could someone check the acceptance criteria before we hand this off?',
  'The desktop pass is green. Mobile still needs a second check.',
  'I added the open questions to the project handoff.',
  'Blocked on a review. I can pick up a different item for now.',
  'The pilot is ready for QA. Please use the sample workspace.',
  'Thanks, I reproduced it and added notes to the task.',
  'No new regressions in the morning pass.',
  'Quick heads-up: I moved the checklist review to tomorrow.',
  'The empty state looks good. Please test the retry action too.',
  'I will take the first follow-up and share a recap here.',
  'Can we confirm the owner and next step before closing this?',
  'Validated with keyboard only. Focus returns to the right control.',
];
const buildStamp = (now: number, minutes: number) => new Date(now + minutes * 60_000).toISOString();

export const workloadWorkspaceId = (size: WorkloadSize) => `ws_scale_${size}`;
export const workloadWorkspaceName = (size: WorkloadSize) => `Scale Demo · ${size.toLocaleString('en-US')} people`;

export function buildWorkloadDemo(size: WorkloadSize, now = Date.now()) {
  const counts = workloadPresets[size];
  if (!counts) throw new Error('Unknown sample workload size.');
  const workspace_id = workloadWorkspaceId(size);
  const id = (kind: string, n: number) => `sd${size}_${kind}${n}`;
  const profiles = Array.from({ length: size }, (_, i) => ({
    id: id('u', i),
    name: i === 0 ? 'Mira Vale' : i === 1 ? 'Rowan Pike' : `${firstNames[i % 16]} ${surnames[(Math.floor(i / 16) + i) % 16]}${i >= 256 ? ` ${i + 1}` : ''}`,
    email: `sample-${i + 1}@scale-demo.invalid`,
    status: ['Offline', 'Working', 'Online', 'In Meeting'][i % 4],
    department: departments[i % departments.length],
  }));
  const projects = Array.from({ length: counts.projects }, (_, i) => {
    const initiative = initiatives[i % initiatives.length];
    const round = Math.floor(i / initiatives.length);
    const phase = phases[round % phases.length];
    const name = i < 3 ? initiative : `${initiative} · ${phase}${round >= phases.length ? ` ${Math.floor(round / phases.length) + 1}` : ''}`;
    return {
      id: id('p', i), workspace_id, name,
      description: `Fictional ${departments[i % departments.length]} project for the ${phase.toLowerCase()} phase.`,
      status: i === 0 ? 'Active' : ['Planning', 'Active', 'Active', 'Completed', 'On Hold'][i % 5],
      owner_id: profiles[i % size].id,
      project_members: [profiles[i % size], profiles[(i * 17 + 1) % size]].map((member) => ({
        user_id: member.id, profiles: { name: member.name },
      })),
      created_at: buildStamp(now, -60 - i * 90),
      due_date: buildStamp(now, (i % 20 - 5) * 1440),
    };
  });
  const tasks = Array.from({ length: counts.tasks }, (_, i) => {
    const project = projects[Math.floor(i / 10)];
    const assignee = profiles[(i * 17) % size];
    const status = project.status === 'Completed' ? 'Done' : taskStates[(i + Math.floor(i / 10)) % taskStates.length];
    return {
      id: id('t', i), workspace_id, project_id: project.id, projects: { name: project.name },
      title: i === 0 ? 'Atlas: Verify mobile handoff' : i === 1 ? 'Atlas: Audit keyboard navigation' : taskPatterns[i % taskPatterns.length],
      status, column: status, priority: priorities[(i + 2) % priorities.length], position: i % 10,
      assignee_id: assignee.id, profiles: { name: assignee.name },
      created_at: buildStamp(now, -30 - i * 6), due_date: buildStamp(now, ((i % 21) - 7) * 1440),
    };
  });
  const channels = teamChannels.slice(0, counts.channels).map((name, i) => ({
    id: id('c', i), workspace_id, name,
    description: i === 1 ? 'A busy sample thread stream for product launch coordination.' : `Sample conversations for ${name.replace(/-/g, ' ')}.`,
    is_private: false, is_direct: false, created_by: DEMO_USER.id, created_at: buildStamp(now, -40_000 + i),
  }));
  const busyCount = Math.round(counts.messages * .3);
  const channelMessages = Array.from({ length: counts.messages }, (_, i) => {
    const channelIndex = i < busyCount ? 1 : ((i - busyCount) % (channels.length - 1));
    const channel = channels[i < busyCount || channelIndex === 0 ? channelIndex : channelIndex + 1];
    const author = profiles[(i * 17 + Math.floor(i / size)) % size];
    return {
      id: id('m', i), workspace_id, channel_id: channel.id, user_id: author.id,
      profiles: { name: author.name },
      content: i === busyCount - 1 ? 'Atlas launch: mobile handoff is ready for review.'
        : i === 0 ? 'Atlas launch checkpoint: QA, design and support owners are confirmed.'
          : messages[(i + channelIndex * 3 + Math.floor(i / 13)) % messages.length],
      created_at: buildStamp(now, -counts.messages + i),
    };
  });
  return {
    workspaces: [{ id: workspace_id, name: workloadWorkspaceName(size), created_by: DEMO_USER.id, is_scale_demo: true }],
    profiles,
    workspace_members: [
      { id: id('wm', size), workspace_id, user_id: DEMO_USER.id, role: 'Owner', status: 'Active',
        profiles: { id: DEMO_USER.id, name: DEMO_USER.user_metadata.full_name } },
      ...profiles.map((profile, i) => ({
        id: id('wm', i), workspace_id, user_id: profile.id,
        role: i % 89 === 0 ? 'Admin' : i % 23 === 0 ? 'Manager' : i % 11 === 0 ? 'Team Lead' : 'Member',
        status: i > 0 && i % 97 === 0 ? 'Pending' : i > 0 && i % 53 === 0 ? 'Suspended' : 'Active',
        profiles: profile,
      })),
    ],
    projects,
    project_members: projects.flatMap((project, i) => project.project_members.map((member, j) => ({
      ...member, id: id('pm', i * 2 + j), workspace_id, project_id: project.id,
    }))),
    tasks,
    channels,
    channel_members: channels.map((row, i) => ({
      id: id('cm', i), workspace_id, channel_id: row.id, user_id: DEMO_USER.id,
      last_read_at: buildStamp(now, i % 3 === 1 ? -90 : 0),
    })),
    messages: channelMessages,
  };
}

export function openWorkloadDemo(size: WorkloadSize) {
  if (!workloadSizes.includes(size)) throw new Error('Unknown sample workload size.');
  const id = workloadWorkspaceId(size);
  const result = installLocalSampleWorkspace(id, () => buildWorkloadDemo(size));
  return { id, name: workloadWorkspaceName(size), ...result };
}
