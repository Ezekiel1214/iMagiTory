export interface Script {
  id: number;
  content: string;
  isContinuation: boolean;
  timestamp: string;
  storyboard?: string[];
}

export interface ConversationTurn {
  role: 'user' | 'model';
  parts: { text: string }[];
  metadata?: {
    scriptId: number;
  };
}
