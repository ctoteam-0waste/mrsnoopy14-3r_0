import api from './api';

export const quizService = {
  start: async () => {
    const response = await api.get('/api/v1/quiz/start');
    return response.data.data || response.data;
  },

  submit: async (questionId: string, selectedAnswer: string) => {
    const response = await api.post('/api/v1/quiz/submit', { questionId, selectedAnswer });
    return response.data.data || response.data;
  },

  // The question's timer ran out. Scored as wrong, but it still counts as answered,
  // so the quiz can complete and the streak goes up. Every question must be submitted.
  submitTimeout: async (questionId: string) => {
    const response = await api.post('/api/v1/quiz/submit', { questionId, timedOut: true });
    return response.data.data || response.data;
  },

  // Quiz days kept on the server (KAR-441): one row per IST day. playedToday is true once
  // today's quiz has started; the streak counts only days with completed: true.
  // Returns { today, playedToday, currentStreak, longestStreak, lastPlayedDate, days[] }.
  history: async () => {
    const response = await api.get('/api/v1/quiz/history');
    return response.data.data || response.data;
  },

  quit: async () => {
    await api.delete('/api/v1/quiz/quit');
  },
};
