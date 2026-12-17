export interface MalzamaPageQuestion {
  id: string;
  prompt: string;
  options: string[];
  correctAnswer: string;
  explanation: string;
}

export interface MalzamaPageData {
  pageNumber: number;
  chapterId: number;
  topicTitle: string;
  lines: string[];
  diagramImage?: string;
  questions: MalzamaPageQuestion[];
}
