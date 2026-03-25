# Blood Pressure Scanner

A web app that uses **Google Gemini AI** (free tier) to analyze blood pressure monitor images and extract readings.

## Live Demo
https://d4hfb4pyuuisq.ok.kimi.link

## Features

- 📸 Upload images of blood pressure monitors
- 🤖 **Real AI analysis** using Google Gemini Flash models
- 📊 Instant results with categories: Normal, Elevated, High (Stage 1 & 2), Crisis, Low
- 💡 Health tips and reference chart
- 📱 Works on mobile and desktop
- 🔒 API key stored locally in browser

## How to Get a FREE API Key

This app uses **Google Gemini AI** which has a generous **free tier** (60 requests per minute):

1. Go to [Google AI Studio](https://aistudio.google.com/app/apikey)
2. Sign in with your Google account
3. Click "Create API Key"
4. Copy your key and paste it in the app

**That's it! No credit card required.**

## How to Run Locally

### Prerequisites
- Node.js 18+ installed on your computer

### Installation Steps

1. **Extract the project files** to a folder

2. **Open a terminal/command prompt** and navigate to the project folder:
   ```bash
   cd blood-pressure-scanner
   ```

3. **Install dependencies**:
   ```bash
   npm install
   ```

4. **Start the development server**:
   ```bash
   npm run dev
   ```

5. **Open your browser** and go to:
   ```
   http://localhost:5173
   ```

## How to Build for Production

```bash
npm run build
```

The built files will be in the `dist/` folder.

## How to Use

1. **Get your free Gemini API key** (see instructions above)
2. **Enter your API key** in the app (stored locally)
3. **Take a clear photo** of your blood pressure monitor screen
4. **Upload the image** and click "Analyze with AI"
5. **View your results** with health recommendations

## Blood Pressure Categories

| Category | Systolic | Diastolic |
|----------|----------|-----------|
| Normal | < 120 | < 80 |
| Elevated | 120-129 | < 80 |
| High Stage 1 | 130-139 | 80-89 |
| High Stage 2 | 140+ | 90+ |
| Crisis | 180+ | 120+ |

## Important Note

This app uses AI to read images, which may not be 100% accurate. Always:

- **Verify readings manually** from your blood pressure monitor
- **Consult a healthcare professional** for medical advice
- **Use certified medical devices** for health monitoring

## Tech Stack

- React + TypeScript
- Vite
- Tailwind CSS
- shadcn/ui components
- Google Gemini AI API

## Privacy

Your API key is stored **only in your browser's localStorage** and is never sent to our servers. All API calls go directly from your browser to Google's servers.

## License

MIT License - Free to use and modify for educational purposes.
