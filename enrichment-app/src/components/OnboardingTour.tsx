'use client';

import { useState, useEffect, useCallback } from 'react';

interface TourStep {
    target: string;
    title: string;
    content: string;
    position?: 'top' | 'bottom' | 'left' | 'right';
}

const TOUR_STEPS: TourStep[] = [
    {
        target: '[data-tour="settings"]',
        title: 'Welcome to Enrichment Studio! 🏆',
        content: 'Start by configuring your API keys in Settings. You\'ll need keys for Mailsfinder, Firecrawl, and your AI provider.',
        position: 'bottom',
    },
    {
        target: '[data-tour="upload"]',
        title: 'Upload Your Data',
        content: 'Upload a CSV file with your leads. The app will auto-detect columns like First Name, Company, Email, and Domain.',
        position: 'bottom',
    },
    {
        target: '[data-tour="enrich"]',
        title: 'Run Enrichment',
        content: 'Choose which tasks to run: scrape websites, find emails, verify them, or generate AI-powered email copy.',
        position: 'bottom',
    },
    {
        target: '[data-tour="history"]',
        title: 'Track Your Progress',
        content: 'View past enrichment jobs and download results anytime from the History section.',
        position: 'bottom',
    },
    {
        target: '[data-tour="theme"]',
        title: 'Switch Themes',
        content: 'Toggle between dark and light mode using the theme button. Your preference is saved automatically.',
        position: 'bottom',
    },
];

export function OnboardingTour({ onComplete }: { onComplete: () => void }) {
    const [currentStep, setCurrentStep] = useState(0);
    const [targetRect, setTargetRect] = useState<DOMRect | null>(null);

    const step = TOUR_STEPS[currentStep];

    const updateTargetPosition = useCallback(() => {
        if (!step) return;
        const element = document.querySelector(step.target);
        if (element) {
            setTargetRect(element.getBoundingClientRect());
        } else {
            setTargetRect(null);
        }
    }, [step]);

    useEffect(() => {
        updateTargetPosition();
        window.addEventListener('resize', updateTargetPosition);
        window.addEventListener('scroll', updateTargetPosition);
        return () => {
            window.removeEventListener('resize', updateTargetPosition);
            window.removeEventListener('scroll', updateTargetPosition);
        };
    }, [updateTargetPosition]);

    const handleNext = () => {
        if (currentStep < TOUR_STEPS.length - 1) {
            setCurrentStep(prev => prev + 1);
        } else {
            onComplete();
        }
    };

    const handleBack = () => {
        if (currentStep > 0) {
            setCurrentStep(prev => prev - 1);
        }
    };

    const handleSkip = () => {
        onComplete();
    };

    if (!step) return null;

    const tooltipStyle: React.CSSProperties = targetRect ? {
        position: 'fixed',
        left: targetRect.left + targetRect.width / 2,
        top: step.position === 'bottom' ? targetRect.bottom + 16 : targetRect.top - 16,
        transform: step.position === 'bottom' ? 'translateX(-50%)' : 'translateX(-50%) translateY(-100%)',
    } : {
        position: 'fixed',
        left: '50%',
        top: '50%',
        transform: 'translate(-50%, -50%)',
    };

    return (
        <div className="onboarding-overlay">
            {/* Spotlight effect */}
            {targetRect && (
                <div
                    className="onboarding-spotlight"
                    style={{
                        left: targetRect.left - 8,
                        top: targetRect.top - 8,
                        width: targetRect.width + 16,
                        height: targetRect.height + 16,
                    }}
                />
            )}

            {/* Tooltip */}
            <div className="onboarding-tooltip" style={tooltipStyle}>
                <div className="onboarding-step-indicator">
                    {currentStep + 1} / {TOUR_STEPS.length}
                </div>
                <h4 className="onboarding-title">{step.title}</h4>
                <p className="onboarding-content">{step.content}</p>
                <div className="onboarding-actions">
                    <button className="btn btn-ghost" onClick={handleSkip}>Skip</button>
                    <div style={{ display: 'flex', gap: '8px' }}>
                        {currentStep > 0 && (
                            <button className="btn btn-secondary" onClick={handleBack}>Back</button>
                        )}
                        <button className="btn btn-primary" onClick={handleNext}>
                            {currentStep === TOUR_STEPS.length - 1 ? 'Get Started' : 'Next'}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}
