import {
  getStoredCategories,
  getStoredProfile,
  getStoredTasks,
} from '../data/initialData';
import { Category, Task, UserProfile } from '../types';

const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:8000').replace(/\/$/, '');
const TOKEN_KEY = 'studyflow_api_token';

interface ApiUser {
  id: number;
  name: string;
  email: string;
  role?: string | null;
  avatar_url?: string | null;
  major?: string | null;
  university?: string | null;
  semester?: string | null;
  daily_study_goal_hours?: string | number | null;
}

interface ApiCategory {
  id: number;
  name: string;
  code: string;
  color: string | null;
  description: string | null;
  instructor?: string | null;
  credits?: number | null;
}

interface ApiTask {
  id: number;
  title: string;
  description: string | null;
  due_date: string;
  due_time: string | null;
  priority: Task['priority'];
  status: Task['status'];
  estimated_minutes: number | null;
  completed_at: string | null;
  created_at: string;
  category?: ApiCategory | null;
}

interface ApiStudySession {
  id: number;
}

interface Envelope<T> {
  message?: string;
  data: T;
}

interface AuthResponse {
  message: string;
  user: ApiUser;
  token: string;
}

export interface StudyReport {
  study: {
    total_study_seconds: number;
    total_study_minutes: number;
    total_study_hours: number;
    completed_focus_sessions: number;
  };
  tasks: {
    total_tasks: number;
    completed_tasks: number;
    pending_tasks: number;
    in_progress_tasks: number;
  };
}

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public errors: Record<string, string[]> = {}
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export function getToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setToken(token: string): void {
  localStorage.setItem(TOKEN_KEY, token);
}

export function clearToken(): void {
  localStorage.removeItem(TOKEN_KEY);
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers = new Headers(init.headers);

  headers.set('Accept', 'application/json');
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, { ...init, headers });
  } catch {
    throw new ApiError('Tidak dapat terhubung ke server Laravel. Periksa koneksi lalu coba lagi.', 0);
  }

  const text = await response.text();
  let payload: Record<string, unknown> | null = null;
  if (text) {
    try {
      payload = JSON.parse(text) as Record<string, unknown>;
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    if (response.status === 401 && path !== '/api/login' && path !== '/api/register') {
      clearToken();
    }
    const message = typeof payload?.message === 'string'
      ? payload.message
      : `Permintaan gagal dengan status ${response.status}.`;
    const errors = (payload?.errors && typeof payload.errors === 'object')
      ? payload.errors as Record<string, string[]>
      : {};
    throw new ApiError(message, response.status, errors);
  }

  return payload as T;
}

function sliceDate(value: string | null | undefined): string {
  return (value || '').slice(0, 10);
}

function sliceTime(value: string | null | undefined): string {
  return (value || '23:59').slice(0, 5);
}

function avatarFor(user: ApiUser): string {
  if (user.avatar_url) {
    return user.avatar_url;
  }
  const initials = (user.name || '?')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('') || '?';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="96" height="96" fill="#E2E8F0"/><text x="50%" y="52%" dominant-baseline="middle" text-anchor="middle" font-family="sans-serif" font-size="34" fill="#334155">${initials}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

export function mapUser(user: ApiUser): UserProfile {
  return {
    name: user.name,
    role: user.role || 'University Student',
    email: user.email,
    avatarUrl: avatarFor(user),
    major: user.major || '',
    university: user.university || '',
    semester: user.semester || '',
    dailyStudyGoalHours: Number(user.daily_study_goal_hours) || 4,
  };
}

export function mapCategory(category: ApiCategory): Category {
  return {
    id: String(category.id),
    name: category.name,
    code: category.code,
    color: category.color || '#2563EB',
    description: category.description || '',
    instructor: category.instructor || undefined,
    credits: category.credits ?? undefined,
  };
}

export function mapTask(task: ApiTask): Task {
  return {
    id: String(task.id),
    title: task.title,
    description: task.description || '',
    category: task.category?.name || '',
    dueDate: sliceDate(task.due_date),
    dueTime: sliceTime(task.due_time),
    priority: task.priority,
    status: task.status,
    createdAt: task.created_at,
    completedAt: task.completed_at || undefined,
    estimatedMinutes: task.estimated_minutes ?? undefined,
  };
}

function categoryPayload(category: Category) {
  return {
    name: category.name,
    code: category.code,
    color: category.color,
    description: category.description || null,
    instructor: category.instructor || null,
    credits: category.credits ?? null,
  };
}

function taskPayload(task: Task, categories: Category[]) {
  const category = categories.find(
    (item) => item.name.toLowerCase() === task.category.trim().toLowerCase()
  );

  return {
    category_id: category ? Number(category.id) : null,
    title: task.title,
    description: task.description || null,
    due_date: task.dueDate,
    due_time: task.dueTime || '23:59',
    priority: task.priority,
    status: task.status,
    estimated_minutes: task.estimatedMinutes ?? null,
  };
}

function validationMessage(error: ApiError): string {
  const firstError = Object.values(error.errors)[0]?.[0];
  return firstError || error.message;
}

export async function login(email: string, password: string): Promise<UserProfile> {
  const response = await request<AuthResponse>('/api/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  setToken(response.token);
  return mapUser(response.user);
}

export async function register(
  name: string,
  email: string,
  password: string,
  passwordConfirmation: string
): Promise<UserProfile> {
  const response = await request<AuthResponse>('/api/register', {
    method: 'POST',
    body: JSON.stringify({
      name,
      email,
      password,
      password_confirmation: passwordConfirmation,
    }),
  });
  setToken(response.token);
  return mapUser(response.user);
}

export async function logout(): Promise<void> {
  try {
    await request('/api/logout', { method: 'POST' });
  } finally {
    clearToken();
  }
}

export async function fetchAuthenticatedUser(): Promise<UserProfile> {
  const response = await request<{ user: ApiUser }>('/api/user');
  return mapUser(response.user);
}

export async function listCategories(): Promise<Category[]> {
  const response = await request<Envelope<ApiCategory[]>>('/api/categories');
  return response.data.map(mapCategory);
}

export async function createCategory(category: Category): Promise<Category> {
  const response = await request<Envelope<ApiCategory>>('/api/categories', {
    method: 'POST',
    body: JSON.stringify(categoryPayload(category)),
  });
  return mapCategory(response.data);
}

export async function updateCategory(category: Category): Promise<Category> {
  const response = await request<Envelope<ApiCategory>>(`/api/categories/${category.id}`, {
    method: 'PUT',
    body: JSON.stringify(categoryPayload(category)),
  });
  return mapCategory(response.data);
}

export async function deleteCategory(id: string): Promise<void> {
  await request(`/api/categories/${id}`, { method: 'DELETE' });
}

export async function listTasks(): Promise<Task[]> {
  const response = await request<Envelope<ApiTask[]>>('/api/tasks');
  return response.data.map(mapTask);
}

export async function createTask(task: Task, categories: Category[]): Promise<Task> {
  const response = await request<Envelope<ApiTask>>('/api/tasks', {
    method: 'POST',
    body: JSON.stringify(taskPayload(task, categories)),
  });
  return mapTask(response.data);
}

export async function updateTask(task: Task, categories: Category[]): Promise<Task> {
  const response = await request<Envelope<ApiTask>>(`/api/tasks/${task.id}`, {
    method: 'PUT',
    body: JSON.stringify(taskPayload(task, categories)),
  });
  return mapTask(response.data);
}

export async function deleteTask(id: string): Promise<void> {
  await request(`/api/tasks/${id}`, { method: 'DELETE' });
}

export async function fetchReport(): Promise<StudyReport> {
  const response = await request<Envelope<StudyReport>>('/api/reports');
  return response.data;
}

export async function updateProfile(profile: UserProfile): Promise<UserProfile> {
  const response = await request<Envelope<ApiUser>>('/api/profile', {
    method: 'PUT',
    body: JSON.stringify({
      name: profile.name,
      email: profile.email,
      avatar_url: profile.avatarUrl.startsWith('data:') ? null : profile.avatarUrl,
      major: profile.major,
      university: profile.university,
      semester: profile.semester,
      daily_study_goal_hours: profile.dailyStudyGoalHours,
    }),
  });
  return mapUser(response.data);
}

export interface StudySessionInput {
  taskId?: string;
  sessionType: 'focus' | 'break';
  plannedDurationSeconds: number;
}

export async function startStudySession(input: StudySessionInput): Promise<string> {
  const response = await request<Envelope<ApiStudySession>>('/api/study-sessions', {
    method: 'POST',
    body: JSON.stringify({
      task_id: input.taskId ? Number(input.taskId) : null,
      session_type: input.sessionType,
      planned_duration_seconds: input.plannedDurationSeconds,
      started_at: new Date().toISOString(),
    }),
  });
  return String(response.data.id);
}

export async function finishStudySession(
  id: string,
  durationSeconds: number,
  status: 'completed' | 'interrupted'
): Promise<void> {
  await request(`/api/study-sessions/${id}`, {
    method: 'PUT',
    body: JSON.stringify({ duration_seconds: durationSeconds, status }),
  });
}

function importKey(email: string): string {
  return `studyflow_imported_user_${email}`;
}

export async function importSampleData(profile: UserProfile): Promise<void> {
  if (localStorage.getItem(importKey(profile.email))) {
    return;
  }

  const sampleCategories = getStoredCategories();
  const sampleTasks = getStoredTasks();
  const sampleProfile = getStoredProfile();

  const existingCategories = await listCategories();
  const existingTasks = await listTasks();

  const codeToId = new Map<string, number>();
  existingCategories.forEach((category) => {
    codeToId.set(category.code.toUpperCase(), Number(category.id));
  });

  for (const category of sampleCategories) {
    const code = category.code.toUpperCase();
    if (codeToId.has(code)) {
      continue;
    }
    const created = await createCategory(category);
    codeToId.set(code, Number(created.id));
  }

  const importedCategories = sampleCategories.map((category) => ({
    ...category,
    id: String(codeToId.get(category.code.toUpperCase()) || ''),
  }));

  const existingKeys = new Set(
    existingTasks.map((task) => `${task.title.trim().toLowerCase()}|${task.dueDate}`)
  );

  for (const task of sampleTasks) {
    const key = `${task.title.trim().toLowerCase()}|${task.dueDate}`;
    if (existingKeys.has(key)) {
      continue;
    }
    await createTask(task, importedCategories);
  }

  await updateProfile({
    ...sampleProfile,
    name: profile.name,
    email: profile.email,
  });

  localStorage.setItem(importKey(profile.email), '1');
}

export async function resetWorkspaceToSampleData(profile: UserProfile): Promise<void> {
  localStorage.removeItem(importKey(profile.email));

  const categories = await listCategories();
  const tasks = await listTasks();

  for (const task of tasks) {
    await deleteTask(task.id);
  }
  for (const category of categories) {
    await deleteCategory(category.id);
  }

  await importSampleData(profile);
}

export { validationMessage };
