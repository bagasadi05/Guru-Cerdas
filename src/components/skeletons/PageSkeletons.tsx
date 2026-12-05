// ============================================
// ENHANCED SKELETON SCREENS
// Comprehensive skeleton components for all page types
// ============================================

import React from 'react';
import { Skeleton } from '../ui/Skeleton';

// ============================================
// ATTENDANCE PAGE SKELETON
// ============================================
export const AttendancePageSkeleton: React.FC = () => (
    <div className="p-4 md:p-6 space-y-6 animate-fade-in">
        {/* Header */}
        <div className="space-y-2">
            <Skeleton className="h-8 w-64" />
            <Skeleton className="h-4 w-96" />
        </div>

        {/* Date Picker and Class Selector */}
        <div className="flex flex-col sm:flex-row gap-4">
            <Skeleton className="h-12 flex-1 rounded-xl" />
            <Skeleton className="h-12 w-48 rounded-xl" />
        </div>

        {/* Stats Grid */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="bg-white dark:bg-gray-800 rounded-2xl p-4 space-y-3">
                    <Skeleton className="h-10 w-10 rounded-xl" />
                    <Skeleton className="h-7 w-16" />
                    <Skeleton className="h-3 w-24" />
                </div>
            ))}
        </div>

        {/* Student List */}
        <div className="space-y-3">
            {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="glass-card rounded-xl p-4 flex items-center gap-4">
                    <Skeleton className="w-12 h-12 rounded-full" />
                    <div className="flex-1 space-y-2">
                        <Skeleton className="h-4 w-40" />
                        <Skeleton className="h-3 w-20" />
                    </div>
                    <div className="flex gap-2">
                        <Skeleton className="w-12 h-12 rounded-lg" />
                        <Skeleton className="w-12 h-12 rounded-lg" />
                        <Skeleton className="w-12 h-12 rounded-lg" />
                        <Skeleton className="w-12 h-12 rounded-lg" />
                    </div>
                </div>
            ))}
        </div>
    </div>
);

// ============================================
// SCHEDULE PAGE SKELETON
// ============================================
export const SchedulePageSkeleton: React.FC = () => (
    <div className="p-4 md:p-6 space-y-6 animate-fade-in">
        {/* Header */}
        <div className="flex items-center justify-between">
            <div className="space-y-2">
                <Skeleton className="h-8 w-48" />
                <Skeleton className="h-4 w-64" />
            </div>
            <Skeleton className="h-10 w-32 rounded-xl" />
        </div>

        {/* Week Navigation */}
        <div className="flex items-center justify-between">
            <Skeleton className="h-10 w-10 rounded-lg" />
            <Skeleton className="h-6 w-48" />
            <Skeleton className="h-10 w-10 rounded-lg" />
        </div>

        {/* Schedule Grid */}
        <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
            {Array.from({ length: 5 }).map((_, dayIndex) => (
                <div key={dayIndex} className="space-y-3">
                    <Skeleton className="h-12 rounded-xl" />
                    {Array.from({ length: 6 }).map((_, slotIndex) => (
                        <div key={slotIndex} className="bg-gradient-to-br from-emerald-50/50 to-slate-50 dark:from-emerald-950/10 dark:to-slate-900 rounded-xl p-3 space-y-2 border border-emerald-200/50 dark:border-emerald-900/25">
                            <Skeleton className="h-4 w-20" />
                            <Skeleton className="h-5 w-full" />
                            <Skeleton className="h-3 w-16" />
                        </div>
                    ))}
                </div>
            ))}
        </div>
    </div>
);

// ============================================
// TASKS PAGE SKELETON
// ============================================
export const TasksPageSkeleton: React.FC = () => (
    <div className="p-4 md:p-6 lg:p-8 space-y-6 animate-fade-in">
        {/* Header */}
        <div className="flex items-start justify-between">
            <div className="space-y-2">
                <Skeleton className="h-8 w-48" />
                <Skeleton className="h-4 w-96" />
            </div>
            <Skeleton className="h-10 w-32 rounded-xl" />
        </div>

        {/* Stats */}
        <div className="grid grid-cols-3 gap-4">
            {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="bg-slate-800/50 rounded-2xl p-6 space-y-2 text-center">
                    <Skeleton className="h-10 w-16 mx-auto" />
                    <Skeleton className="h-3 w-20 mx-auto" />
                </div>
            ))}
        </div>

        {/* Filter Tabs */}
        <div className="flex gap-2">
            <Skeleton className="h-10 w-32 rounded-full" />
            <Skeleton className="h-10 w-32 rounded-full" />
            <Skeleton className="h-10 w-24 rounded-full" />
        </div>

        {/* Task List */}
        <div className="space-y-3">
            {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="bg-white dark:bg-slate-800/80 rounded-xl p-4 flex items-center gap-4">
                    <Skeleton className="w-5 h-5 rounded" />
                    <div className="flex-1 space-y-2">
                        <Skeleton className="h-4 w-2/3" />
                        <Skeleton className="h-3 w-24" />
                    </div>
                    <Skeleton className="w-12 h-6 rounded-full" />
                </div>
            ))}
        </div>
    </div>
);

// ============================================
// SETTINGS PAGE SKELETON
// ============================================
export const SettingsPageSkeleton: React.FC = () => (
    <div className="p-4 md:p-6 space-y-6 animate-fade-in max-w-4xl mx-auto">
        {/* Header */}
        <div className="space-y-2">
            <Skeleton className="h-8 w-48" />
            <Skeleton className="h-4 w-96" />
        </div>

        {/* Settings Sections */}
        {Array.from({ length: 4 }).map((_, sectionIndex) => (
            <div key={sectionIndex} className="glass-card rounded-2xl p-6 space-y-4">
                <Skeleton className="h-6 w-40" />
                <div className="space-y-3">
                    {Array.from({ length: 3 }).map((_, itemIndex) => (
                        <div key={itemIndex} className="flex items-center justify-between py-3 border-b border-gray-200 dark:border-gray-700 last:border-0">
                            <div className="space-y-1">
                                <Skeleton className="h-4 w-32" />
                                <Skeleton className="h-3 w-48" />
                            </div>
                            <Skeleton className="h-6 w-12 rounded-full" />
                        </div>
                    ))}
                </div>
            </div>
        ))}
    </div>
);

// ============================================
// STUDENT DETAIL PAGE SKELETON
// ============================================
export const StudentDetailPageSkeleton: React.FC = () => (
    <div className="p-4 md:p-6 space-y-6 animate-fade-in">
        {/* Header with Back Button */}
        <div className="flex items-center gap-4">
            <Skeleton className="w-10 h-10 rounded-lg" />
            <Skeleton className="h-8 w-48" />
        </div>

        {/* Profile Card */}
        <div className="glass-card rounded-2xl p-6 space-y-4">
            <div className="flex flex-col md:flex-row gap-6">
                <Skeleton className="w-32 h-32 rounded-full mx-auto md:mx-0" />
                <div className="flex-1 space-y-3">
                    <Skeleton className="h-7 w-48" />
                    <Skeleton className="h-4 w-32" />
                    <div className="flex gap-2">
                        <Skeleton className="h-8 w-24 rounded-lg" />
                        <Skeleton className="h-8 w-24 rounded-lg" />
                    </div>
                </div>
            </div>
        </div>

        {/* Stats Grid */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="glass-card rounded-2xl p-4 space-y-2">
                    <Skeleton className="h-8 w-8 rounded-lg" />
                    <Skeleton className="h-6 w-16" />
                    <Skeleton className="h-3 w-20" />
                </div>
            ))}
        </div>

        {/* Charts */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="glass-card rounded-2xl p-5 space-y-4">
                <Skeleton className="h-5 w-32" />
                <Skeleton className="h-48 rounded-lg" />
            </div>
            <div className="glass-card rounded-2xl p-5 space-y-4">
                <Skeleton className="h-5 w-32" />
                <Skeleton className="h-48 rounded-lg" />
            </div>
        </div>
    </div>
);

// ============================================
// MASS INPUT PAGE SKELETON
// ============================================
export const MassInputPageSkeleton: React.FC = () => (
    <div className="p-4 md:p-6 space-y-6 animate-fade-in">
        {/* Header */}
        <div className="space-y-2">
            <Skeleton className="h-8 w-48" />
            <Skeleton className="h-4 w-96" />
        </div>

        {/* Filters */}
        <div className="flex flex-col md:flex-row gap-4">
            <Skeleton className="h-12 flex-1 rounded-xl" />
            <Skeleton className="h-12 w-48 rounded-xl" />
            <Skeleton className="h-12 w-48 rounded-xl" />
        </div>

        {/* Data Table */}
        <div className="glass-card rounded-2xl overflow-hidden">
            {/* Table Header */}
            <div className="bg-gray-50 dark:bg-gray-900 p-4 border-b border-gray-200 dark:border-gray-700">
                <div className="grid grid-cols-6 gap-4">
                    {Array.from({ length: 6 }).map((_, i) => (
                        <Skeleton key={i} className="h-4" />
                    ))}
                </div>
            </div>
            {/* Table Rows */}
            <div className="p-4 space-y-3">
                {Array.from({ length: 10 }).map((_, i) => (
                    <div key={i} className="grid grid-cols-6 gap-4 py-2">
                        {Array.from({ length: 6 }).map((_, j) => (
                            <Skeleton key={j} className="h-10 rounded-lg" />
                        ))}
                    </div>
                ))}
            </div>
        </div>
    </div>
);

// ============================================
// REPORT PAGE SKELETON
// ============================================
export const ReportPageSkeleton: React.FC = () => (
    <div className="h-[100svh] flex flex-col md:flex-row bg-slate-50 dark:bg-slate-950 font-sans overflow-hidden animate-fade-in">
        {/* Sidebar / Settings Panel Skeleton */}
        <aside className="hidden md:flex w-80 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex-col p-5 space-y-6">
            <div className="flex items-center gap-2 pb-4 border-b border-slate-200 dark:border-slate-800">
                <Skeleton className="w-5 h-5 rounded" />
                <Skeleton className="h-6 w-32" />
            </div>
            <div className="space-y-4 flex-1">
                {Array.from({ length: 4 }).map((_, i) => (
                    <div key={i} className="space-y-2">
                        <Skeleton className="h-4 w-24" />
                        <Skeleton className="h-10 w-full rounded-xl" />
                    </div>
                ))}
            </div>
            <div className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                <Skeleton className="h-12 w-full rounded-xl" />
                <Skeleton className="h-12 w-full rounded-xl" />
            </div>
        </aside>

        {/* Main Preview Area Skeleton */}
        <div className="flex-1 flex flex-col h-full overflow-hidden bg-slate-100 dark:bg-black/20">
            {/* Desktop Header Skeleton */}
            <header className="h-16 bg-white dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between px-6 z-10 flex-shrink-0">
                <div className="flex items-center gap-4">
                    <Skeleton className="h-8 w-24 rounded-lg" />
                    <div className="h-6 w-px bg-slate-200 dark:bg-slate-800"></div>
                    <Skeleton className="h-6 w-40" />
                </div>
                <Skeleton className="h-8 w-60 rounded-full" />
            </header>

            {/* Preview Content Skeleton */}
            <main className="flex-1 overflow-y-auto p-4 md:p-8 flex justify-center custom-scrollbar bg-gradient-to-br from-slate-100 to-slate-200 dark:from-slate-900 dark:to-slate-950">
                <div className="w-full md:w-[210mm] md:min-h-[297mm] bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 shadow-xl rounded-2xl p-6 md:p-[20mm] border border-slate-200 dark:border-slate-700 space-y-6">
                    {/* Header Letterhead */}
                    <div className="border border-slate-300 dark:border-slate-700 rounded-2xl p-4 md:p-5 flex items-center gap-4">
                        <Skeleton className="w-16 h-16 md:w-20 md:h-20 rounded-xl" />
                        <div className="flex-1 space-y-2 text-center">
                            <Skeleton className="h-3 w-3/4 mx-auto" />
                            <Skeleton className="h-4 w-1/2 mx-auto" />
                            <Skeleton className="h-3 w-2/3 mx-auto" />
                        </div>
                    </div>

                    {/* Student Info Grid */}
                    <div className="grid grid-cols-2 gap-4 py-4 border-b border-slate-200 dark:border-slate-800">
                        <div className="space-y-2">
                            <Skeleton className="h-4 w-3/4" />
                            <Skeleton className="h-4 w-1/2" />
                        </div>
                        <div className="space-y-2">
                            <Skeleton className="h-4 w-2/3" />
                            <Skeleton className="h-4 w-1/2" />
                        </div>
                    </div>

                    {/* Academic Table Skeleton */}
                    <div className="space-y-3">
                        <div className="flex gap-4 border-b border-slate-300 dark:border-slate-700 pb-2">
                            <Skeleton className="h-5 w-12" />
                            <Skeleton className="h-5 flex-1" />
                            <Skeleton className="h-5 w-20" />
                            <Skeleton className="h-5 w-24" />
                        </div>
                        {Array.from({ length: 6 }).map((_, i) => (
                            <div key={i} className="flex gap-4 py-2 border-b border-slate-100 dark:border-slate-800/50">
                                <Skeleton className="h-4 w-12" />
                                <Skeleton className="h-4 flex-1" />
                                <Skeleton className="h-4 w-20" />
                                <Skeleton className="h-4 w-24" />
                            </div>
                        ))}
                    </div>

                    {/* Signature section */}
                    <div className="grid grid-cols-3 gap-6 pt-12">
                        <div className="space-y-2 text-center">
                            <Skeleton className="h-3 w-24 mx-auto" />
                            <div className="h-16" />
                            <Skeleton className="h-4 w-32 mx-auto" />
                        </div>
                        <div className="space-y-2 text-center">
                            <Skeleton className="h-3 w-24 mx-auto" />
                            <div className="h-16" />
                            <Skeleton className="h-4 w-32 mx-auto" />
                        </div>
                        <div className="space-y-2 text-center">
                            <Skeleton className="h-3 w-24 mx-auto" />
                            <div className="h-16" />
                            <Skeleton className="h-4 w-32 mx-auto" />
                        </div>
                    </div>
                </div>
            </main>
        </div>
    </div>
);

// ============================================
// PARENT PORTAL PAGE SKELETON
// ============================================
export const ParentPortalPageSkeleton: React.FC = () => (
    <div className="fixed inset-0 overflow-y-auto bg-slate-100 dark:bg-slate-950 font-sans text-slate-900 dark:text-slate-100 animate-fade-in">
        {/* Header Skeleton */}
        <header className="sticky top-0 z-50 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800/80 px-4 py-3">
            <div className="max-w-6xl mx-auto flex items-center justify-between">
                <div className="flex items-center gap-3">
                    <Skeleton className="w-10 h-10 rounded-full" />
                    <div className="space-y-1">
                        <Skeleton className="h-4 w-32" />
                        <Skeleton className="h-3 w-20" />
                    </div>
                </div>
                <div className="flex items-center gap-2">
                    <Skeleton className="w-8 h-8 rounded-full" />
                    <Skeleton className="w-8 h-8 rounded-full" />
                </div>
            </div>
        </header>

        {/* Content Wrapper */}
        <main className="max-w-6xl mx-auto px-4 py-6 space-y-6 pb-24">
            {/* Quick Actions / Navigation Skeleton */}
            <div className="grid grid-cols-4 gap-2 sm:gap-4">
                {Array.from({ length: 4 }).map((_, i) => (
                    <div key={i} className="flex flex-col items-center p-3 bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 space-y-2">
                        <Skeleton className="w-10 h-10 rounded-full" />
                        <Skeleton className="h-3 w-16" />
                    </div>
                ))}
            </div>

            {/* Announcement / Welcome Card */}
            <div className="bg-gradient-to-br from-emerald-50/50 to-slate-50 dark:from-emerald-950/10 dark:to-slate-900/50 border border-emerald-100/50 dark:border-emerald-900/20 rounded-2xl p-5 md:p-6 space-y-3">
                <Skeleton className="h-6 w-48" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-3/4" />
            </div>

            {/* Primary content grid: Stats & Schedule */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {/* Stats Widget Skeleton */}
                <div className="md:col-span-2 space-y-4">
                    <Skeleton className="h-6 w-32" />
                    <div className="grid grid-cols-2 gap-4">
                        {Array.from({ length: 4 }).map((_, i) => (
                            <div key={i} className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4 space-y-3">
                                <Skeleton className="w-8 h-8 rounded-lg" />
                                <Skeleton className="h-6 w-16" />
                                <Skeleton className="h-3 w-24" />
                            </div>
                        ))}
                    </div>
                </div>

                {/* Today's Schedule Skeleton */}
                <div className="md:col-span-1 space-y-4">
                    <Skeleton className="h-6 w-40" />
                    <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-3xl p-5 space-y-4">
                        {Array.from({ length: 3 }).map((_, i) => (
                            <div key={i} className="flex gap-3 items-start border-l-2 border-emerald-500 pl-3">
                                <div className="space-y-1 flex-1">
                                    <Skeleton className="h-4 w-32" />
                                    <Skeleton className="h-3 w-20" />
                                </div>
                                <Skeleton className="h-5 w-16 rounded" />
                            </div>
                        ))}
                    </div>
                </div>
            </div>
        </main>
    </div>
);

// ============================================
// ADMIN PAGE SKELETON
// ============================================
export const AdminPageSkeleton: React.FC = () => (
  <div className="p-4 md:p-6 space-y-6 animate-fade-in">
    <div className="space-y-2">
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-4 w-72" />
    </div>
    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="glass-card rounded-2xl p-4 space-y-3">
          <Skeleton className="h-10 w-10 rounded-xl" />
          <Skeleton className="h-7 w-16" />
          <Skeleton className="h-3 w-24" />
        </div>
      ))}
    </div>
    <div className="flex gap-2 overflow-x-auto">
      {Array.from({ length: 5 }).map((_, i) => (
        <Skeleton key={i} className="h-10 w-28 rounded-full flex-shrink-0" />
      ))}
    </div>
    <div className="glass-card rounded-2xl overflow-hidden">
      <div className="p-4 border-b border-slate-200 dark:border-slate-800">
        <div className="flex gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-4 flex-1" />
          ))}
        </div>
      </div>
      <div className="p-4 space-y-3">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="flex gap-4 py-2">
            {Array.from({ length: 4 }).map((_, j) => (
              <Skeleton key={j} className="h-8 flex-1 rounded-lg" />
            ))}
          </div>
        ))}
      </div>
    </div>
  </div>
);

// ============================================
// BRANKAS PAGE SKELETON
// ============================================
export const BrankasPageSkeleton: React.FC = () => (
  <div className="p-4 md:p-6 space-y-6 animate-fade-in">
    <div className="flex items-center justify-between">
      <div className="space-y-2">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-4 w-64" />
      </div>
    </div>
    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="glass-card rounded-2xl p-5 space-y-3 text-center">
          <Skeleton className="h-12 w-12 rounded-2xl mx-auto" />
          <Skeleton className="h-5 w-20 mx-auto" />
          <Skeleton className="h-3 w-16 mx-auto" />
        </div>
      ))}
    </div>
    <div className="flex gap-2">
      <Skeleton className="h-12 flex-1 rounded-xl" />
    </div>
    <div className="space-y-3">
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} className="glass-card rounded-xl p-4 flex items-center gap-4">
          <Skeleton className="w-10 h-10 rounded-xl" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-3 w-24" />
          </div>
          <Skeleton className="w-8 h-8 rounded-lg" />
        </div>
      ))}
    </div>
  </div>
);

// ============================================
// PEMULIHAN PAGE SKELETON
// ============================================
export const PemulihanPageSkeleton: React.FC = () => (
  <div className="p-4 md:p-6 space-y-6 animate-fade-in">
    <div className="space-y-2">
      <Skeleton className="h-8 w-56" />
      <Skeleton className="h-4 w-80" />
    </div>
    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="glass-card rounded-2xl p-4 space-y-2">
          <Skeleton className="h-4 w-16" />
          <Skeleton className="h-8 w-12" />
        </div>
      ))}
    </div>
    <div className="flex gap-2">
      {Array.from({ length: 3 }).map((_, i) => (
        <Skeleton key={i} className="h-10 w-28 rounded-full" />
      ))}
    </div>
    <div className="glass-card rounded-2xl overflow-hidden">
      <div className="p-4 border-b border-slate-200 dark:border-slate-800">
        <div className="flex gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-4 flex-1" />
          ))}
        </div>
      </div>
      <div className="p-4 space-y-3">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="flex gap-4 py-2">
            {Array.from({ length: 4 }).map((_, j) => (
              <Skeleton key={j} className="h-6 flex-1 rounded" />
            ))}
          </div>
        ))}
      </div>
    </div>
  </div>
);

// ============================================
// BINTANG DASHBOARD PAGE SKELETON
// ============================================
export const BintangDashboardPageSkeleton: React.FC = () => (
  <div className="p-4 md:p-6 space-y-6 animate-fade-in">
    <div className="flex items-center justify-between">
      <div className="space-y-2">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-4 w-72" />
      </div>
    </div>
    <div className="flex flex-col sm:flex-row gap-4">
      <Skeleton className="h-12 flex-1 rounded-xl" />
      <Skeleton className="h-12 w-40 rounded-xl" />
    </div>
    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="glass-card rounded-2xl p-4 space-y-3">
          <Skeleton className="h-10 w-10 rounded-xl" />
          <Skeleton className="h-7 w-14" />
          <Skeleton className="h-3 w-20" />
        </div>
      ))}
    </div>
    <div className="flex gap-2">
      {Array.from({ length: 3 }).map((_, i) => (
        <Skeleton key={i} className="h-10 w-28 rounded-full" />
      ))}
    </div>
    <div className="space-y-3">
      {Array.from({ length: 5 }).map((_, i) => (
        <div key={i} className="glass-card rounded-xl p-4 flex items-center gap-4">
          <Skeleton className="w-10 h-10 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="h-3 w-24" />
          </div>
          <Skeleton className="w-16 h-6 rounded-full" />
          <div className="flex gap-2">
            <Skeleton className="w-8 h-8 rounded-lg" />
            <Skeleton className="w-8 h-8 rounded-lg" />
          </div>
        </div>
      ))}
    </div>
  </div>
);

// ============================================
// MODUL AJAR CREATOR PAGE SKELETON
// ============================================
export const ModulAjarCreatorPageSkeleton: React.FC = () => (
  <div className="p-4 md:p-6 space-y-6 animate-fade-in max-w-4xl mx-auto">
    <div className="space-y-2">
      <Skeleton className="h-8 w-56" />
      <Skeleton className="h-4 w-80" />
    </div>
    <div className="glass-card rounded-2xl p-6 space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="space-y-2">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-12 w-full rounded-xl" />
          </div>
        ))}
      </div>
      <div className="space-y-2">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-32 w-full rounded-xl" />
      </div>
      <div className="flex justify-end gap-3 pt-2">
        <Skeleton className="h-12 w-28 rounded-xl" />
        <Skeleton className="h-12 w-36 rounded-xl" />
      </div>
    </div>
    <div className="flex gap-2">
      {Array.from({ length: 2 }).map((_, i) => (
        <Skeleton key={i} className="h-10 w-28 rounded-full" />
      ))}
    </div>
  </div>
);

// ============================================
// EXTRACURRICULAR PAGE SKELETON
// ============================================
export const ExtracurricularPageSkeleton: React.FC = () => (
  <div className="p-4 md:p-6 space-y-6 animate-fade-in">
    <div className="flex items-center justify-between">
      <div className="space-y-2">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-4 w-64" />
      </div>
      <Skeleton className="h-10 w-32 rounded-xl" />
    </div>
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} className="glass-card rounded-2xl p-5 space-y-4">
          <div className="flex items-center gap-3">
            <Skeleton className="w-12 h-12 rounded-full" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-5 w-32" />
              <Skeleton className="h-3 w-20" />
            </div>
          </div>
          <div className="flex gap-2">
            <Skeleton className="h-8 w-16 rounded-full" />
            <Skeleton className="h-8 w-16 rounded-full" />
          </div>
          <Skeleton className="h-3 w-full" />
          <div className="flex justify-between items-center">
            <div className="flex -space-x-2">
              {Array.from({ length: 3 }).map((_, j) => (
                <Skeleton key={j} className="w-8 h-8 rounded-full border-2 border-white dark:border-slate-800" />
              ))}
            </div>
            <Skeleton className="h-8 w-20 rounded-lg" />
          </div>
        </div>
      ))}
    </div>
  </div>
);

// Export all skeletons
export default {
    AttendancePageSkeleton,
    SchedulePageSkeleton,
    TasksPageSkeleton,
    SettingsPageSkeleton,
    StudentDetailPageSkeleton,
    MassInputPageSkeleton,
    ReportPageSkeleton,
    ParentPortalPageSkeleton,
    AdminPageSkeleton,
    BrankasPageSkeleton,
    PemulihanPageSkeleton,
    BintangDashboardPageSkeleton,
    ModulAjarCreatorPageSkeleton,
    ExtracurricularPageSkeleton,
};
