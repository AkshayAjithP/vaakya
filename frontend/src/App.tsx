import { ThemeProvider } from './context/ThemeContext';
import { WritingStudio } from './pages/WritingStudio';

export function App() {
  return (
    <ThemeProvider>
      <WritingStudio />
    </ThemeProvider>
  );
}

export default App;
