import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Calendar, Clock, Play, Pause, RotateCcw, Target } from 'lucide-react';
import { Task, Category } from '../../types';
import { formatDeadlineRelative } from '../../utils/taskUtils';

interface UpcomingDeadlinesProps {
  tasks: Task[];
  categories: Category[];
  onSelectTask: (task: Task) => void;
  onStartFocus: (taskId: string | undefined, plannedSeconds: number, sessionType: 'focus' | 'break') => Promise<string>;
  onFinishFocus: (id: string, durationSeconds: number, status: 'completed' | 'interrupted') => Promise<void>;
}

export const UpcomingDeadlines: React.FC<UpcomingDeadlinesProps> = ({
  tasks,
  categories,
  onSelectTask,
  onStartFocus,
  onFinishFocus,
}) => {
  const STUDY_SECONDS = 25 * 60;
  const BREAK_SECONDS = 5 * 60;

  const [timerSeconds, setTimerSeconds] = React.useState<number>(STUDY_SECONDS);
  const [isRunning, setIsRunning] = React.useState<boolean>(false);
  const [timerMode, setTimerMode] = React.useState<'study' | 'break'>('study');
  const [activeSessionId, setActiveSessionId] = React.useState<string | null>(null);
  const [focusTaskId, setFocusTaskId] = React.useState<string | undefined>(undefined);
  const [busy, setBusy] = React.useState(false);
  const completionHandled = React.useRef(false);

  const plannedSeconds = timerMode === 'study' ? STUDY_SECONDS : BREAK_SECONDS;
  const elapsedSeconds = Math.max(plannedSeconds - timerSeconds, 0);

  const upcomingTasks = tasks
    .filter((t) => t.status !== 'Completed')
    .sort((a, b) => `${a.dueDate} ${a.dueTime}`.localeCompare(`${b.dueDate} ${b.dueTime}`))
    .slice(0, 4);

  const focusedTask = upcomingTasks.find((task) => task.id === focusTaskId);

  const formatTimer = (sec: number) => {
    const mins = Math.floor(sec / 60);
    const s = sec % 60;
    return `${mins.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const getCategoryColor = (catName: string) => {
    const found = categories.find((c) => c.name.toLowerCase() === catName.toLowerCase());
    return found ? found.color : '#2563EB';
  };

  const advanceMode = () => {
    const nextMode = timerMode === 'study' ? 'break' : 'study';
    setTimerMode(nextMode);
    setTimerSeconds(nextMode === 'study' ? STUDY_SECONDS : BREAK_SECONDS);
    setFocusTaskId(undefined);
  };

  const startTimer = async (taskId?: string, force = false) => {
    if (busy || (activeSessionId && !force)) {
      setIsRunning(true);
      return;
    }

    setBusy(true);
    try {
      const id = await onStartFocus(
        taskId || focusTaskId,
        plannedSeconds,
        timerMode === 'study' ? 'focus' : 'break'
      );
      setActiveSessionId(id);
      setIsRunning(true);
    } catch {
      setIsRunning(false);
    } finally {
      setBusy(false);
    }
  };

  const pauseTimer = async () => {
    setIsRunning(false);
    if (!activeSessionId || completionHandled.current) {
      return;
    }

    setBusy(true);
    try {
      await onFinishFocus(activeSessionId, elapsedSeconds, 'interrupted');
    } finally {
      setActiveSessionId(null);
      setBusy(false);
    }
  };

  const toggleTimer = () => {
    if (isRunning) {
      void pauseTimer();
    } else {
      void startTimer();
    }
  };

  const resetTimer = async () => {
    setIsRunning(false);
    if (activeSessionId && !completionHandled.current) {
      setBusy(true);
      try {
        await onFinishFocus(activeSessionId, elapsedSeconds, 'interrupted');
      } finally {
        setActiveSessionId(null);
        setBusy(false);
      }
    }
    setTimerSeconds(plannedSeconds);
    setFocusTaskId(undefined);
  };

  const focusOnTask = async (taskId: string) => {
    setFocusTaskId(taskId);
    if (isRunning || activeSessionId) {
      await pauseTimer();
    }
    setActiveSessionId(null);
    setTimerSeconds(plannedSeconds);
    await startTimer(taskId, true);
  };

  React.useEffect(() => {
    let interval: NodeJS.Timeout | null = null;
    if (isRunning && timerSeconds > 0) {
      interval = setInterval(() => {
        setTimerSeconds((prev) => prev - 1);
      }, 1000);
    }
    return () => {
      if (interval) {
        clearInterval(interval);
      }
    };
  }, [isRunning, timerSeconds]);

  React.useEffect(() => {
    if (timerSeconds > 0 || completionHandled.current) {
      return;
    }

    completionHandled.current = true;
    setIsRunning(false);

    const complete = async () => {
      if (activeSessionId) {
        await onFinishFocus(activeSessionId, plannedSeconds, 'completed');
      }
      setActiveSessionId(null);
      completionHandled.current = false;
      advanceMode();
    };

    void complete();
  }, [timerSeconds, activeSessionId, onFinishFocus, plannedSeconds]);

  return (
    <div className="space-y-4">
      <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Upcoming Deadlines</h3>
            <p className="text-xs text-slate-500">Approaching milestones & submissions</p>
          </div>
          <Calendar className="w-4 h-4 text-slate-400" />
        </div>

        <div className="space-y-2.5">
          {upcomingTasks.length === 0 ? (
            <p className="text-xs text-slate-400 py-4 text-center">No pending deadlines</p>
          ) : (
            <AnimatePresence mode="popLayout">
              {upcomingTasks.map((task) => {
                const deadline = formatDeadlineRelative(task.dueDate, task.dueTime);
                const catColor = getCategoryColor(task.category);

                return (
                  <motion.div
                    layout
                    key={task.id}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.95 }}
                    whileHover={{ x: 2, transition: { duration: 0.15 } }}
                    className="p-2.5 rounded-lg border border-slate-100 hover:border-slate-200 hover:bg-slate-50/70 transition-all"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onSelectTask(task)}
                        className="text-left text-xs font-semibold text-slate-800 leading-snug truncate hover:text-blue-700 rounded focus:outline-hidden focus:ring-2 focus:ring-blue-500/30"
                      >
                        {task.title}
                      </button>
                      <span
                        className={`text-[10px] font-medium shrink-0 px-1.5 py-0.5 rounded ${
                          deadline.isOverdue
                            ? 'text-red-700 bg-red-50'
                            : deadline.isToday
                            ? 'text-amber-800 bg-amber-50'
                            : 'text-blue-700 bg-blue-50'
                        }`}
                      >
                        {deadline.text}
                      </span>
                    </div>

                    <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                      <span className="flex items-center gap-1.5 truncate">
                        <span
                          className="w-2 h-2 rounded-full inline-block shrink-0"
                          style={{ backgroundColor: catColor }}
                        />
                        <span className="truncate">{task.category}</span>
                      </span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void focusOnTask(task.id)}
                        className="inline-flex items-center gap-1 shrink-0 px-2 py-1 text-[10px] font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md focus:outline-hidden focus:ring-2 focus:ring-blue-500/30 disabled:opacity-50"
                      >
                        <Target className="w-3 h-3" />
                        Focus
                      </button>
                    </div>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          )}
        </div>
      </div>

      <div className="relative overflow-hidden bg-slate-900 text-white p-4 rounded-xl border border-slate-800 shadow-md">
        <div className="absolute -top-12 -right-12 w-32 h-32 bg-blue-500/20 rounded-full blur-2xl pointer-events-none" />
        <div className="relative z-10">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-blue-400" />
              <span className="text-xs font-semibold uppercase text-slate-300">
                {timerMode === 'study' ? 'Deep Work Sprint' : 'Rest Break'}
              </span>
            </div>
            <span className="text-[10px] font-mono text-slate-400">25 / 5</span>
          </div>

          <div className="flex items-center justify-between mt-2">
            <div className="min-w-0">
              <div className="text-2xl font-bold font-mono tracking-tight text-white tabular-nums">
                {formatTimer(timerSeconds)}
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5 truncate max-w-[190px]">
                {focusedTask
                  ? `Focusing on ${focusedTask.title}`
                  : timerMode === 'study'
                    ? 'Select a deadline or start a free session'
                    : 'Step away from screen'}
              </p>
              {activeSessionId && (
                <p className="text-[10px] text-emerald-400 mt-0.5">Session saved to Laravel</p>
              )}
            </div>

            <div className="flex items-center gap-2">
              <motion.button
                whileHover={{ scale: 1.08 }}
                whileTap={{ scale: 0.92 }}
                disabled={busy}
                onClick={toggleTimer}
                className="p-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 active:bg-blue-700 text-white transition-colors shadow-xs focus:outline-hidden focus:ring-2 focus:ring-blue-400/50 disabled:opacity-60"
                aria-label={isRunning ? 'Pause study timer' : 'Start study timer'}
              >
                {isRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 fill-white" />}
              </motion.button>
              <motion.button
                whileHover={{ scale: 1.08, rotate: -45 }}
                whileTap={{ scale: 0.92 }}
                disabled={busy}
                onClick={() => void resetTimer()}
                className="p-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors focus:outline-hidden focus:ring-2 focus:ring-slate-500/50 disabled:opacity-60"
                aria-label="Reset timer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </motion.button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
