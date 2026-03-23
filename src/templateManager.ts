import * as fs from 'fs';
import * as path from 'path';
import { app } from 'electron';
import { MessageVariation, VariationItem } from './types';

export interface KeyEntry {
  id: string;
  key: string;
  selectionMode: 'random' | 'sequential' | 'fixed';
  variations: VariationItem[];
  createdAt: number;
  lastUsed: number;
}

export class TemplateManager {
  private filePath: string;
  private vault: KeyEntry[] = [];

  constructor() {
    const userDataPath = app.getPath('userData');
    this.filePath = path.join(userDataPath, 'key_vault.json');
    this.loadVault();
  }

  private loadVault(): void {
    try {
      if (fs.existsSync(this.filePath)) {
        const data = fs.readFileSync(this.filePath, 'utf-8');
        this.vault = JSON.parse(data);
      }
    } catch (error) {
      console.error('Error loading key vault:', error);
      this.vault = [];
    }
  }

  private saveVault(): void {
    try {
      fs.writeFileSync(this.filePath, JSON.stringify(this.vault, null, 2));
    } catch (error) {
      console.error('Error saving key vault:', error);
    }
  }

  getAllKeys(): KeyEntry[] {
    return this.vault;
  }

  saveKey(entry: Omit<KeyEntry, 'id' | 'createdAt' | 'lastUsed'>): KeyEntry {
    const id = `k-${Date.now()}`;
    const newEntry: KeyEntry = {
      ...entry,
      id,
      createdAt: Date.now(),
      lastUsed: Date.now()
    };
    
    // Check for duplicate key names
    const existingIdx = this.vault.findIndex(k => k.key.toLowerCase() === entry.key.toLowerCase());
    if (existingIdx !== -1) {
        this.vault[existingIdx] = { ...this.vault[existingIdx], ...entry, lastUsed: Date.now() };
        this.saveVault();
        return this.vault[existingIdx];
    }

    this.vault.push(newEntry);
    this.saveVault();
    return newEntry;
  }

  deleteKey(id: string): void {
    this.vault = this.vault.filter(k => k.id !== id);
    this.saveVault();
  }

  updateLastUsed(id: string): void {
    const key = this.vault.find(k => k.id === id);
    if (key) {
      key.lastUsed = Date.now();
      this.saveVault();
    }
  }
}
