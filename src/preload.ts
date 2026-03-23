import { contextBridge, ipcRenderer } from 'electron';
import { SessionData, Campaign, LogEntry, EnhancedLogEntry, LogFilter } from './types';

contextBridge.exposeInMainWorld('electronAPI', {
  addSession: () => ipcRenderer.invoke('session:add'),
  deleteSession: (sessionId: string) => ipcRenderer.invoke('session:delete', sessionId),
  renameSession: (sessionId: string, name: string) => ipcRenderer.invoke('session:rename', { sessionId, name }),
  openChat: (sessionId: string) => ipcRenderer.invoke('session:open-chat', sessionId),
  refreshSession: (sessionId: string) => ipcRenderer.invoke('session:refresh', sessionId),
  listSessions: () => ipcRenderer.invoke('session:list'),
  onSessionUpdate: (callback: (sessions: SessionData[]) => void) => {
    ipcRenderer.on('session:updated', (event, sessions) => callback(sessions));
  },

  createCampaign: (campaignData: Omit<Campaign, 'id' | 'createdAt' | 'stats' | 'status'>) =>
    ipcRenderer.invoke('campaign:create', campaignData),
  listCampaigns: () => ipcRenderer.invoke('campaign:list'),
  getCampaign: (campaignId: string) => ipcRenderer.invoke('campaign:get', campaignId),
  deleteCampaign: (campaignId: string) => ipcRenderer.invoke('campaign:delete', campaignId),
  startCampaign: (campaignId: string) => ipcRenderer.invoke('campaign:start', campaignId),
  pauseCampaign: (campaignId: string) => ipcRenderer.invoke('campaign:pause', campaignId),
  resumeCampaign: (campaignId: string) => ipcRenderer.invoke('campaign:resume', campaignId),
  stopCampaign: (campaignId: string) => ipcRenderer.invoke('campaign:stop', campaignId),
  onCampaignUpdate: (callback: (campaigns: Campaign[]) => void) => {
    ipcRenderer.on('campaign:updated', (event, campaigns) => callback(campaigns));
  },


  getEnhancedLogs: (filters?: LogFilter) => ipcRenderer.invoke('log:enhanced:get', filters),
  getLogStats: () => ipcRenderer.invoke('log:enhanced:stats'),
  exportLogs: (format: 'json' | 'csv' | 'text', filters?: LogFilter) => ipcRenderer.invoke('log:enhanced:export', format, filters),
  clearLogs: (campaignId?: string) => ipcRenderer.invoke('log:enhanced:clear', campaignId),
  cleanupOldLogs: (daysToKeep: number) => ipcRenderer.invoke('log:enhanced:cleanup', daysToKeep),
  onEnhancedLogUpdate: (callback: (logs: EnhancedLogEntry[]) => void) => {
    ipcRenderer.on('log:enhanced:updated', (event, logs) => callback(logs));
  },

  // Template/Variation Manager
  listTemplates: () => ipcRenderer.invoke('template:list'),
  saveTemplate: (data: any) => ipcRenderer.invoke('template:save', data),
  deleteTemplate: (id: string) => ipcRenderer.invoke('template:delete', id),
  markTemplateUsed: (id: string) => ipcRenderer.invoke('template:mark-used', id),

  // Window Controls
  winMinimize: () => ipcRenderer.send('window:minimize'),
  winMaximize: () => ipcRenderer.send('window:maximize'),
  winClose: () => ipcRenderer.send('window:close'),
  winToggleFullscreen: () => ipcRenderer.send('window:toggle-fullscreen'),
  winIsMaximized: () => ipcRenderer.invoke('window:is-maximized'),
});
