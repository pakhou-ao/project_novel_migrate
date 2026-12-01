declare module 'flow-sdk' {
  export type FlowAspectRatio = '1:1' | '3:4' | '4:3' | '2:3' | '3:2' | '9:16' | '16:9';

  export interface FlowUploadOptions {
    base64: string;
    mimeType: 'image/png' | 'image/jpeg' | 'video/mp4';
    name?: string;
  }

  export interface FlowGenerateImageOptions {
    prompt: string;
    aspectRatio: FlowAspectRatio;
    modelDisplayName?: '🍌 Nano Banana 2.1' | string;
    referenceImageMediaIds?: string[];
  }

  export interface FlowGenerateImageResult {
    base64?: string;
    mimeType?: string;
    mediaId?: string;
  }

  export const Flow: {
    upload(options: FlowUploadOptions): Promise<{ mediaId: string }>;
    generate: {
      image(options: FlowGenerateImageOptions): Promise<FlowGenerateImageResult>;
    };
  };
}
