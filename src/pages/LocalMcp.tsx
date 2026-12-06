import { useWorkspace } from '@/contexts/WorkspaceContext';
import McpSettingsPanel from '@/components/settings/McpSettingsPanel';

export default function LocalMcp() {
  const { userRole } = useWorkspace();
  if (!import.meta.env.DEV || !['Super Admin', 'Owner', 'Admin'].includes(userRole)) return <p>Local MCP setup is available to administrators in development.</p>;
  return <McpSettingsPanel />;
}
