import axios from 'axios';
import { API_CONFIG } from '../api/config';

const api = axios.create({
  baseURL: API_CONFIG.BASE_URL,
  timeout: API_CONFIG.TIMEOUT,
});


export default api;
