interface ViteTypeOptions {
  strictImportMetaEnv: unknown;
}

interface ImportMetaEnv {
  readonly ENVIRONMENTS_HASH: string;
  readonly VITE_BEATLEADER_API_URL?: string;
  readonly VITE_BEATSAVER_API_URL?: string;
  readonly VITE_CAPTURE_PARENT_ORIGINS?: string;
  readonly VITE_ENABLED_SOURCES?: string;
  readonly VITE_LUDUS_URL?: string;
  readonly VITE_SCORESABER_API_URL?: string;
}

interface Navigator {
  readonly audioSession?: {
    type: 'auto' | 'playback' | 'transient' | 'transient-solo' | 'ambient' | 'play-and-record';
  };
}
