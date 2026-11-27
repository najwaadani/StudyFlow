import React, { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Task,
  Category,
  UserProfile,
  NavigationTab
} from './types';
import {
  ApiError,
  clearToken,
  createCategory,
  createTask,
  deleteCategory,
  deleteTask,
  fetchAuthenticatedUser,
  fetchReport,
  finishStudySession,
  getToken,
  importSampleData,
  listCategories,
  listTasks,
  logout,
  resetWorkspaceToSampleData,
  startStudySession,
  StudyReport,
  updateCategory,
  updateProfile,
  updateTask,
  validationMessage
} from './lib/api';
import { computeTaskStatistics } from './utils/taskUtils';
import { Sidebar } from './components/layout/Sidebar';
import { TopNavbar } from './components/layout/TopNavbar';
import { DashboardView } from './components/dashboard/DashboardView';
import { TasksView } from './components/tasks/TasksView';
import { CalendarView } from './components/calendar/CalendarView';
import { CategoriesView } from './components/categories/CategoriesView';
import { ReportsView } from './components/reports/ReportsView';
import { SettingsView } from './components/settings/SettingsView';
import { TaskModal } from './components/modals/TaskModal';
import { TaskDetailModal } from './components/modals/TaskDetailModal';
import { CategoryModal } from './components/modals/CategoryModal';
import { ToastContainer, ToastMessage } from './components/common/Toast';
import { LandingPage } from './components/landing/LandingPage';
import { AuthScreen } from './components/auth/AuthScreen';
import { LogOut } from 'lucide-react';

export default function App() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [report, setReport] = useState<StudyReport | null>(null);
  const [viewMode, setViewMode] = useState<'landing' | 'auth' | 'app'>('landing');
  const [bootstrapping, setBootstrapping] = useState(true);
  const [syncError, setSyncError] = useState('');

  const [currentTab, setCurrentTab] = useState<NavigationTab>('overview');
  const [globalSearch, setGlobalSearch] = useState<string>('');
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState<boolean>(false);

  const [isTaskModalOpen, setIsTaskModalOpen] = useState<boolean>(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [taskDefaultDate, setTaskDefaultDate] = useState<string | undefined>(undefined);

  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState<boolean>(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);

  const [selectedTaskForDetail, setSelectedTaskForDetail] = useState<Task | null>(null);
  const [isLogoutModalOpen, setIsLogoutModalOpen] = useState<boolean>(false);
  const [tasksFilterParam, setTasksFilterParam] = useState<string>('All');

  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const addToast = useCallback((type: ToastMessage['type'], title: string, message?: string) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
    setToasts((prev) => [...prev, { id, type, title, message }]);
  }, []);

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const errorMessage = useCallback((err: unknown) => {
    return err instanceof ApiError ? validationMessage(err) : 'Something went wrong. Please try again.';
  }, []);

  const loadWorkspace = useCallback(async () => {
    const [nextCategories, nextTasks, nextReport] = await Promise.all([
      listCategories(),
      listTasks(),
      fetchReport(),
    ]);
    setCategories(nextCategories);
    setTasks(nextTasks);
    setReport(nextReport);
  }, []);

  useEffect(() => {
    let cancelled = false;

    const bootstrap = async () => {
      if (!getToken()) {
        setBootstrapping(false);
        return;
      }

      try {
        const profile = await fetchAuthenticatedUser();
        await loadWorkspace();
        if (!cancelled) {
          setUserProfile(profile);
          setViewMode('app');
        }
      } catch (err) {
        clearToken();
        if (!cancelled) {
          setUserProfile(null);
          setViewMode('landing');
          addToast('error', 'Session expired', errorMessage(err));
        }
      } finally {
        if (!cancelled) {
          setBootstrapping(false);
        }
      }
    };

    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [addToast, errorMessage, loadWorkspace]);

  const handleAuthenticated = useCallback(async (profile: UserProfile) => {
    setUserProfile(profile);
    setViewMode('app');
    localStorage.setItem('studyflow_view_mode', 'app');

    try {
      await importSampleData(profile);
      await loadWorkspace();
      addToast('success', 'Signed in', `Workspace synced for ${profile.name}.`);
    } catch (err) {
      setSyncError(errorMessage(err));
      addToast('error', 'Sync failed', errorMessage(err));
    }
  }, [addToast, errorMessage, loadWorkspace]);

  const handleRetrySync = async () => {
    setSyncError('');
    try {
      await loadWorkspace();
      addToast('success', 'Synced', 'Workspace data refreshed from Laravel.');
    } catch (err) {
      setSyncError(errorMessage(err));
      addToast('error', 'Sync failed', errorMessage(err));
    }
  };

  const handleSaveTask = async (taskData: Task) => {
    const isEditing = tasks.some((t) => t.id === taskData.id);
    try {
      const saved = isEditing
        ? await updateTask(taskData, categories)
        : await createTask(taskData, categories);
      setTasks((prev) => isEditing
        ? prev.map((t) => (t.id === saved.id ? saved : t))
        : [saved, ...prev]);
      setSelectedTaskForDetail((prev) => (prev?.id === saved.id ? saved : prev));
      setReport(await fetchReport());
      addToast(
        isEditing ? 'info' : 'success',
        isEditing ? 'Task Updated' : 'Task Created',
        `"${saved.title}" saved to your Laravel workspace.`
      );
    } catch (err) {
      addToast('error', 'Task not saved', errorMessage(err));
      throw err;
    }
  };

  const handleDeleteTask = async (taskId: string) => {
    const taskToDelete = tasks.find((t) => t.id === taskId);
    try {
      await deleteTask(taskId);
      setTasks((prev) => prev.filter((t) => t.id !== taskId));
      if (selectedTaskForDetail?.id === taskId) {
        setSelectedTaskForDetail(null);
      }
      setReport(await fetchReport());
      addToast('warning', 'Task Removed', taskToDelete ? `"${taskToDelete.title}" deleted.` : 'Task deleted.');
    } catch (err) {
      addToast('error', 'Task not deleted', errorMessage(err));
    }
  };

  const handleToggleTaskStatus = async (taskId: string) => {
    const target = tasks.find((t) => t.id === taskId);
    if (!target) {
      return;
    }

    const nextStatus: Task['status'] = target.status === 'Completed' ? 'Pending' : 'Completed';
    try {
      const saved = await updateTask({ ...target, status: nextStatus }, categories);
      setTasks((prev) => prev.map((t) => (t.id === saved.id ? saved : t)));
      setSelectedTaskForDetail((prev) => (prev?.id === saved.id ? saved : prev));
      setReport(await fetchReport());
      if (nextStatus === 'Completed') {
        addToast('success', 'Milestone Completed!', `"${saved.title}" marked as finished.`);
      } else {
        addToast('info', 'Task Reopened', `"${saved.title}" set back to active status.`);
      }
    } catch (err) {
      addToast('error', 'Status not updated', errorMessage(err));
    }
  };

  const handleSaveCategory = async (catData: Category) => {
    const isEditing = categories.some((c) => c.id === catData.id);
    try {
      const saved = isEditing
        ? await updateCategory(catData)
        : await createCategory(catData);
      setCategories((prev) => isEditing
        ? prev.map((c) => (c.id === saved.id ? saved : c))
        : [...prev, saved]);
      setTasks(await listTasks());
      addToast(
        'success',
        isEditing ? 'Category Updated' : 'Category Created',
        `Course "${saved.name}" saved to your Laravel workspace.`
      );
    } catch (err) {
      addToast('error', 'Category not saved', errorMessage(err));
      throw err;
    }
  };

  const handleDeleteCategory = async (catId: string) => {
    const cat = categories.find((c) => c.id === catId);
    try {
      await deleteCategory(catId);
      await loadWorkspace();
      addToast('warning', 'Category Deleted', cat ? `"${cat.name}" removed.` : 'Category removed.');
    } catch (err) {
      addToast('error', 'Category not deleted', errorMessage(err));
    }
  };

  const handleFilterFromDashboard = (statusKey: string) => {
    setTasksFilterParam(statusKey);
    setCurrentTab('tasks');
  };

  const handleResetData = async () => {
    if (!userProfile) {
      return;
    }
    try {
      await resetWorkspaceToSampleData(userProfile);
      await loadWorkspace();
      setTasksFilterParam('All');
      addToast('info', 'Sample Data Restored', 'Sample tasks and courses were imported into Laravel.');
    } catch (err) {
      addToast('error', 'Reset failed', errorMessage(err));
    }
  };

  const handleUpdateProfile = async (updated: UserProfile): Promise<UserProfile> => {
    try {
      const saved = await updateProfile(updated);
      setUserProfile(saved);
      addToast('success', 'Profile Updated', 'Profile changes were saved to Laravel.');
      return saved;
    } catch (err) {
      addToast('error', 'Profile not saved', errorMessage(err));
      throw err;
    }
  };

  const handleStartFocus = async (
    taskId: string | undefined,
    plannedSeconds: number,
    sessionType: 'focus' | 'break'
  ): Promise<string> => {
    try {
      return await startStudySession({ taskId, plannedDurationSeconds: plannedSeconds, sessionType });
    } catch (err) {
      addToast('error', 'Session not started', errorMessage(err));
      throw err;
    }
  };

  const handleFinishFocus = async (
    id: string,
    durationSeconds: number,
    status: 'completed' | 'interrupted'
  ) => {
    try {
      await finishStudySession(id, durationSeconds, status);
      setReport(await fetchReport());
    } catch (err) {
      addToast('error', 'Session not saved', errorMessage(err));
    }
  };

  const stats = { ...computeTaskStatistics(tasks) };
  if (report) {
    stats.total = report.tasks.total_tasks;
    stats.completed = report.tasks.completed_tasks;
    stats.pending = report.tasks.pending_tasks;
    stats.inProgress = report.tasks.in_progress_tasks;
    stats.completionRate = stats.total ? Math.round((stats.completed / stats.total) * 100) : 0;
  }

  const handleSearchChange = (q: string) => {
    setGlobalSearch(q);
    if (q && currentTab !== 'tasks') {
      setCurrentTab('tasks');
    }
  };

  const handleLaunchApp = () => {
    if (getToken() && userProfile) {
      setViewMode('app');
      localStorage.setItem('studyflow_view_mode', 'app');
    } else {
      setViewMode('auth');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleGoToLanding = () => {
    setViewMode('landing');
    localStorage.setItem('studyflow_view_mode', 'landing');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLogout = async () => {
    setIsLogoutModalOpen(false);
    try {
      await logout();
    } catch (err) {
      addToast('warning', 'Signed out locally', errorMessage(err));
    }
    clearToken();
    setUserProfile(null);
    setTasks([]);
    setCategories([]);
    setReport(null);
    setViewMode('landing');
    localStorage.setItem('studyflow_view_mode', 'landing');
    addToast('info', 'Signed out', 'Your Laravel token was removed from this browser.');
  };

  if (bootstrapping) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-3 text-slate-600">
        <motion.div
          animate={{ rotate: 360 }}
          transition={{ repeat: Infinity, duration: 1, ease: 'linear' }}
          className="w-7 h-7 border-2 border-slate-200 border-t-blue-600 rounded-full"
        />
        <p className="text-xs font-medium">Menyiapkan workspace StudyFlow...</p>
      </div>
    );
  }

  if (viewMode === 'landing') {
    return (
      <div className="min-h-screen bg-slate-50 antialiased text-slate-900 selection:bg-blue-100 selection:text-blue-900">
        <LandingPage onLaunchApp={handleLaunchApp} tasksCount={tasks.length} />
        <ToastContainer toasts={toasts} onDismiss={removeToast} />
      </div>
    );
  }

  if (viewMode === 'auth') {
    return (
      <div className="min-h-screen bg-slate-50 antialiased text-slate-900">
        <AuthScreen onAuthenticated={handleAuthenticated} onBackToLanding={handleGoToLanding} />
        <ToastContainer toasts={toasts} onDismiss={removeToast} />
      </div>
    );
  }

  if (!userProfile) {
    return null;
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row antialiased text-slate-900 selection:bg-blue-100 selection:text-blue-900">
      <Sidebar
        currentTab={currentTab}
        onSelectTab={(tab) => {
          setCurrentTab(tab);
          if (tab !== 'tasks') {
            setTasksFilterParam('All');
          }
        }}
        tasksCount={tasks.length}
        overdueCount={stats.overdue}
        completionRate={stats.completionRate}
        userProfile={userProfile}
        isOpenMobile={isMobileMenuOpen}
        onCloseMobile={() => setIsMobileMenuOpen(false)}
        onLogoutClick={() => setIsLogoutModalOpen(true)}
        onGoToLanding={handleGoToLanding}
      />

      <div className="flex-1 lg:pl-64 flex flex-col min-w-0 min-h-screen">
        <TopNavbar
          currentTab={currentTab}
          onOpenMobileMenu={() => setIsMobileMenuOpen(true)}
          onOpenAddTask={() => {
            setEditingTask(null);
            setTaskDefaultDate(undefined);
            setIsTaskModalOpen(true);
          }}
          searchQuery={globalSearch}
          onSearchChange={handleSearchChange}
          tasks={tasks}
          userProfile={userProfile}
          onSelectTab={setCurrentTab}
          onLogoutClick={() => setIsLogoutModalOpen(true)}
          onGoToLanding={handleGoToLanding}
        />

        {syncError && (
          <div className="mx-4 mt-4 sm:mx-6 lg:mx-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-4 py-3 bg-red-50 border border-red-100 rounded-lg">
            <p className="text-xs text-red-700">{syncError}</p>
            <button
              type="button"
              onClick={() => void handleRetrySync()}
              className="self-start sm:self-auto px-3 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-md focus:outline-hidden focus:ring-2 focus:ring-red-500/30"
            >
              Retry sync
            </button>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          <AnimatePresence mode="wait">
            <motion.div
              key={currentTab}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            >
              {currentTab === 'overview' && (
                <DashboardView
                  tasks={tasks}
                  categories={categories}
                  userProfile={userProfile}
                  onOpenAddTask={() => {
                    setEditingTask(null);
                    setTaskDefaultDate(undefined);
                    setIsTaskModalOpen(true);
                  }}
                  onToggleTask={handleToggleTaskStatus}
                  onSelectTask={setSelectedTaskForDetail}
                  onViewAllTasks={() => setCurrentTab('tasks')}
                  onFilterByStatus={handleFilterFromDashboard}
                  onStartFocus={handleStartFocus}
                  onFinishFocus={handleFinishFocus}
                />
              )}

              {currentTab === 'tasks' && (
                <TasksView
                  tasks={tasks}
                  categories={categories}
                  onOpenAddTask={() => {
                    setEditingTask(null);
                    setTaskDefaultDate(undefined);
                    setIsTaskModalOpen(true);
                  }}
                  onEditTask={(task) => {
                    setEditingTask(task);
                    setIsTaskModalOpen(true);
                  }}
                  onDeleteTask={handleDeleteTask}
                  onToggleTask={handleToggleTaskStatus}
                  onSelectTask={setSelectedTaskForDetail}
                  initialStatusFilter={tasksFilterParam}
                />
              )}

              {currentTab === 'calendar' && (
                <CalendarView
                  tasks={tasks}
                  categories={categories}
                  onSelectTask={setSelectedTaskForDetail}
                  onAddTaskForDate={(dateStr) => {
                    setEditingTask(null);
                    setTaskDefaultDate(dateStr);
                    setIsTaskModalOpen(true);
                  }}
                />
              )}

              {currentTab === 'categories' && (
                <CategoriesView
                  categories={categories}
                  tasks={tasks}
                  onOpenAddCategory={() => {
                    setEditingCategory(null);
                    setIsCategoryModalOpen(true);
                  }}
                  onEditCategory={(cat) => {
                    setEditingCategory(cat);
                    setIsCategoryModalOpen(true);
                  }}
                  onDeleteCategory={handleDeleteCategory}
                  onSelectCategoryTasks={(catName) => {
                    setTasksFilterParam('All');
                    setGlobalSearch(catName);
                    setCurrentTab('tasks');
                  }}
                  onSelectTask={setSelectedTaskForDetail}
                />
              )}

              {currentTab === 'reports' && report && (
                <ReportsView tasks={tasks} categories={categories} report={report} />
              )}

              {currentTab === 'settings' && (
                <SettingsView
                  userProfile={userProfile}
                  onUpdateProfile={handleUpdateProfile}
                  onResetData={handleResetData}
                  tasks={tasks}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      <TaskModal
        isOpen={isTaskModalOpen}
        onClose={() => setIsTaskModalOpen(false)}
        onSaveTask={handleSaveTask}
        editingTask={editingTask}
        categories={categories}
        defaultDate={taskDefaultDate}
      />

      <TaskDetailModal
        task={selectedTaskForDetail}
        categoryObj={categories.find(
          (c) => c.name.toLowerCase() === selectedTaskForDetail?.category.toLowerCase()
        )}
        onClose={() => setSelectedTaskForDetail(null)}
        onEdit={(task) => {
          setEditingTask(task);
          setIsTaskModalOpen(true);
        }}
        onDelete={handleDeleteTask}
        onToggleStatus={handleToggleTaskStatus}
      />

      <CategoryModal
        isOpen={isCategoryModalOpen}
        onClose={() => setIsCategoryModalOpen(false)}
        onSaveCategory={handleSaveCategory}
        editingCategory={editingCategory}
      />

      <AnimatePresence>
        {isLogoutModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsLogoutModalOpen(false)}
              className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
              aria-hidden="true"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 15 }}
              transition={{ type: 'spring', damping: 25, stiffness: 350 }}
              className="relative w-full max-w-sm bg-white rounded-xl shadow-2xl border border-slate-200 p-6 text-center z-10"
            >
              <div className="w-12 h-12 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center mx-auto mb-3">
                <LogOut className="w-6 h-6" />
              </div>
              <h3 className="text-base font-bold text-slate-900">Sign out of StudyFlow?</h3>
              <p className="text-xs text-slate-500 mt-1">
                You are signed in as <strong>{userProfile.name}</strong> ({userProfile.email}). Your work stays in Laravel.
              </p>
              <div className="mt-5 flex items-center justify-center gap-3">
                <motion.button
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={() => setIsLogoutModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition-colors focus:outline-hidden focus:ring-2 focus:ring-slate-400/30"
                >
                  Cancel
                </motion.button>
                <motion.button
                  whileHover={{ scale: 1.02, y: -1 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={() => void handleLogout()}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-all shadow-xs focus:outline-hidden focus:ring-2 focus:ring-blue-500/30"
                >
                  Sign out
                </motion.button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <ToastContainer toasts={toasts} onDismiss={removeToast} />
    </div>
  );
}
