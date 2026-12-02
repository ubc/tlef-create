import { ReactNode, useEffect, useState } from 'react';
import { matchPath, useLocation, useNavigationType } from 'react-router-dom';
import { Menu, PanelLeftOpen } from 'lucide-react';
import Sidebar from './Sidebar';
import NotificationSystem from './NotificationSystem';
import CreateGuide from './help/CreateGuide';
import '../styles/components/Layout.css';

interface LayoutProps {
    children: ReactNode;
}

const Layout = ({ children }: LayoutProps) => {
    const [isSidebarOpen, setIsSidebarOpen] = useState(false);
    const { pathname } = useLocation();
    const navigationType = useNavigationType();
    const quizPath = matchPath('/course/:courseId/quiz/:quizId', pathname) ? pathname : null;
    const [expandedQuizPath, setExpandedQuizPath] = useState<string | null>(null);

    const [sidebarPreference, setSidebarPreference] = useState(() => { try { return localStorage.getItem('create-sidebar-collapsed') === 'true'; } catch { return false; } });
    const collapsed = quizPath ? expandedQuizPath !== quizPath : sidebarPreference;
    const animateQuizEntry = quizPath && !sidebarPreference && navigationType === 'PUSH';

    useEffect(() => {
        setExpandedQuizPath(null);
        if (quizPath) setIsSidebarOpen(false);
    }, [quizPath]);

    const toggleSidebar = () => {
        if (quizPath) {
            setExpandedQuizPath(collapsed ? quizPath : null);
            return;
        }
        const next = !sidebarPreference;
        setSidebarPreference(next);
        try { localStorage.setItem('create-sidebar-collapsed', String(next)); } catch { /* Storage may be unavailable. */ }
    };

    return (
        <div className={`app-layout${collapsed ? ' sidebar-collapsed' : ''}${animateQuizEntry ? ' quiz-sidebar-auto-collapse' : ''}`}>
            {collapsed && <div className="sidebar-rail"><button onClick={toggleSidebar} aria-label="Expand sidebar" aria-expanded={false}><PanelLeftOpen size={21} /></button></div>}
            <button
                className="mobile-menu-button"
                onClick={() => setIsSidebarOpen(true)}
                aria-label="Open menu"
            >
                <Menu size={24} />
            </button>
            <Sidebar collapsed={collapsed} onToggleCollapse={toggleSidebar} isOpen={isSidebarOpen} onClose={() => setIsSidebarOpen(false)} />
            <main className="main-content">
                <div className="content-area">
                    {children}
                </div>
            </main>
            <NotificationSystem />
            <CreateGuide />
        </div>
    );
};

export default Layout;
