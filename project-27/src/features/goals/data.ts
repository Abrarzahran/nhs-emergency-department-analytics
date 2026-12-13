import { useRows, useSetting } from '@/hooks/data';
import type { ExecData } from '@/domain/execution';

export function useExecData() {
  const sessions = useRows('sessions'), applications = useRows('applications'), contacts = useRows('contacts'), actionLogs = useRows('actionLogs'), workouts = useRows('workouts'), reflections = useRows('reflections'), weekPlans = useRows('weekPlans');
  const [targets] = useSetting('weeklyTargets');
  const loading = !sessions || !applications || !contacts || !actionLogs || !workouts || !reflections || !weekPlans;
  const data: ExecData = { sessions: sessions ?? [], applications: applications ?? [], contacts: contacts ?? [], actionLogs: actionLogs ?? [], workouts: workouts ?? [], reflections: reflections ?? [], weekPlans: weekPlans ?? [] };
  return { loading, data, targets };
}
