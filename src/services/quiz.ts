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

  // Quiz days kept on the server (KAR-441): one row per IST day, counted when a quiz
  // starts. Returns { today, playedToday, currentStreak, longestStreak, lastPlayedDate, days[] }.
  history: async () => {
    const response = await api.get('/api/v1/quiz/history');
    return response.data.data || response.data;
  },

  quit: async () => {
    await api.delete('/api/v1/quiz/quit');
  },
};
