import React from 'react';

import type { MilestoneStatus } from '../types/execution.types';
import { MILESTONE_STATUS_CONFIG } from '../utils/milestone-status';

export const MilestoneStatusBadge: React.FC<{
  status: MilestoneStatus;
}> = ({ status }) => {
  const config = MILESTONE_STATUS_CONFIG[status] ?? MILESTONE_STATUS_CONFIG.NOT_STARTED;
  const Icon = config.icon;

  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 4,
        padding: '4px 10px',
        borderRadius: 20,
        backgroundColor: config.bg,
        color: config.color,
        fontSize: 11,
        fontWeight: 600,
        whiteSpace: 'nowrap',
      }}
    >
      <Icon size={12} />
      {config.label}
    </span>
  );
};
