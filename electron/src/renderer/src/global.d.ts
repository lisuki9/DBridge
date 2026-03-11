import type { ElectronApi } from '@dbridge/common';

declare global {
  interface Window {
    api: ElectronApi;
  }
}

export {};
