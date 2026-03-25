import { useState, useRef, useCallback, useEffect } from 'react';
import { Upload, Camera, Heart, AlertCircle, CheckCircle, Activity, Info, Key, ExternalLink } from 'lucide-react';
import { GoogleGenAI } from '@google/genai';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Progress } from '@/components/ui/progress';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';

interface BloodPressureResult {
  systolic: number;
  diastolic: number;
  pulse?: number;
  category: 'normal' | 'elevated' | 'high-stage1' | 'high-stage2' | 'crisis' | 'low';
  message: string;
}

function analyzeBloodPressure(systolic: number, diastolic: number): BloodPressureResult['category'] {
  if (systolic < 90 || diastolic < 60) return 'low';
  if (systolic >= 180 || diastolic >= 120) return 'crisis';
  if (systolic >= 140 || diastolic >= 90) return 'high-stage2';
  if (systolic >= 130 || diastolic >= 80) return 'high-stage1';
  if (systolic >= 120 && diastolic < 80) return 'elevated';
  return 'normal';
}

function getCategoryMessage(category: BloodPressureResult['category']): string {
  switch (category) {
    case 'normal':
      return 'Your blood pressure is in the normal range. Great job maintaining your health!';
    case 'elevated':
      return 'Your blood pressure is slightly elevated. Consider lifestyle changes like reducing salt intake and exercising.';
    case 'high-stage1':
      return 'You have Stage 1 Hypertension. Please consult with a healthcare provider for guidance.';
    case 'high-stage2':
      return 'You have Stage 2 Hypertension. It is important to see a doctor soon for proper management.';
    case 'crisis':
      return 'HYPERTENSIVE CRISIS! Seek emergency medical attention immediately!';
    case 'low':
      return 'Your blood pressure is low. If you feel dizzy or faint, please consult a doctor.';
    default:
      return '';
  }
}

function getCategoryColor(category: BloodPressureResult['category']): string {
  switch (category) {
    case 'normal': return 'text-green-600 bg-green-50 border-green-200';
    case 'elevated': return 'text-yellow-600 bg-yellow-50 border-yellow-200';
    case 'high-stage1': return 'text-orange-600 bg-orange-50 border-orange-200';
    case 'high-stage2': return 'text-red-600 bg-red-50 border-red-200';
    case 'crisis': return 'text-red-700 bg-red-100 border-red-300';
    case 'low': return 'text-blue-600 bg-blue-50 border-blue-200';
    default: return '';
  }
}

function getCategoryLabel(category: BloodPressureResult['category']): string {
  switch (category) {
    case 'normal': return 'Normal';
    case 'elevated': return 'Elevated';
    case 'high-stage1': return 'High Blood Pressure (Stage 1)';
    case 'high-stage2': return 'High Blood Pressure (Stage 2)';
    case 'crisis': return 'Hypertensive Crisis';
    case 'low': return 'Low Blood Pressure';
    default: return '';
  }
}

// Extract base64 data from data URL
function getBase64FromDataUrl(dataUrl: string): string {
  return dataUrl.split(',')[1];
}

const GEMINI_MODEL_CANDIDATES = [
  'gemini-2.5-flash',
  'gemini-2.0-flash',
  'gemini-1.5-flash-latest',
  'gemini-1.5-flash',
];

const MAX_RATE_LIMIT_RETRIES = 3;

class RateLimitError extends Error {
  retryAfterSeconds: number;

  constructor(message: string, retryAfterSeconds: number) {
    super(message);
    this.name = 'RateLimitError';
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getRetryDelayMs(attempt: number): number {
  // Exponential backoff with a cap.
  return Math.min(1000 * 2 ** attempt, 30000);
}

// Call Google Gemini API for blood pressure analysis
async function analyzeWithGemini(imageData: string, apiKey: string): Promise<BloodPressureResult> {
  const base64Image = getBase64FromDataUrl(imageData);
  const ai = new GoogleGenAI({ apiKey });
  
  const prompt = `Analyze this blood pressure monitor image and extract the readings.
  
Look for:
1. Systolic pressure (the top number, usually higher)
2. Diastolic pressure (the bottom number, usually lower)
3. Pulse/heart rate if visible

Respond ONLY in this exact JSON format:
{
  "systolic": <number>,
  "diastolic": <number>,
  "pulse": <number or null if not visible>
}

If you cannot clearly read the numbers, respond with:
{
  "error": "Could not read blood pressure values clearly"
}`;

  let lastErrorMessage = '';

  for (const modelName of GEMINI_MODEL_CANDIDATES) {
    for (let attempt = 0; attempt <= MAX_RATE_LIMIT_RETRIES; attempt++) {
      try {
        const response: any = await ai.models.generateContent({
          model: modelName,
          contents: [
            {
              role: 'user',
              parts: [
                { text: prompt },
                {
                  inlineData: {
                    mimeType: 'image/jpeg',
                    data: base64Image,
                  },
                },
              ],
            },
          ],
          config: {
            temperature: 0,
          },
        });

        const text: string = typeof response?.text === 'string' ? response.text : '';

        if (!text) {
          throw new Error('No response from AI');
        }

        const jsonMatch = text.match(/\{[\s\S]*\}/);
        if (!jsonMatch) {
          throw new Error('Could not parse AI response');
        }

        const result = JSON.parse(jsonMatch[0]);

        if (result.error) {
          throw new Error(result.error);
        }

        if (!result.systolic || !result.diastolic) {
          throw new Error('Could not read blood pressure values from image');
        }

        const category = analyzeBloodPressure(result.systolic, result.diastolic);

        return {
          systolic: result.systolic,
          diastolic: result.diastolic,
          pulse: result.pulse || undefined,
          category,
          message: getCategoryMessage(category),
        };
      } catch (err: any) {
        const errorMessage = err?.message || String(err);
        const statusCode = Number(err?.status || err?.code || 0);
        lastErrorMessage = errorMessage;

        const isRateLimit =
          statusCode === 429 ||
          /429|RESOURCE_EXHAUSTED|rate limit|quota/i.test(errorMessage);

        if (isRateLimit) {
          const retryDelayMs = getRetryDelayMs(attempt);
          const retryAfterSeconds = Math.max(1, Math.ceil(retryDelayMs / 1000));

          if (attempt < MAX_RATE_LIMIT_RETRIES) {
            await sleep(retryDelayMs);
            continue;
          }

          throw new RateLimitError(
            `Rate limit exceeded. Too many requests were sent to Gemini. Please wait ${retryAfterSeconds} seconds and try again.`,
            retryAfterSeconds
          );
        }

        if (/API_KEY_HTTP_REFERRER_BLOCKED/i.test(errorMessage)) {
          throw new Error(
            'API key is restricted by HTTP referrer. In Google Cloud Console, allow localhost (for example: http://localhost:5173/*), or use an unrestricted key for local testing.'
          );
        }
 
        if (/permission|PERMISSION_DENIED|not authorized|not enabled/i.test(errorMessage)) {
          throw new Error(
            'API key permission issue. Make sure this key was created in Google AI Studio for Gemini API access, or enable Generative Language API for the project.'
          );
        }

        if (/api[ _-]?key|API_KEY_INVALID|invalid API key|not valid/i.test(errorMessage)) {
          throw new Error('Invalid API key. Please check your Gemini API key.');
        }

        const isModelUnsupported =
          /is not found for API version|is not supported for generateContent|model .* not found|unknown model/i.test(errorMessage);

        if (isModelUnsupported) {
          break;
        }

        throw new Error(`API error: ${errorMessage}`);
      }
    }
  }

  throw new Error(
    `No supported Gemini model is available for this API key. Last error: ${lastErrorMessage}`
  );
}

export default function App() {
  const [image, setImage] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [result, setResult] = useState<BloodPressureResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [apiKey, setApiKey] = useState<string>(() => localStorage.getItem('geminiApiKey') || '');
  const [showApiDialog, setShowApiDialog] = useState(false);
  const [tempApiKey, setTempApiKey] = useState('');
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (cooldownSeconds <= 0) return;

    const timerId = window.setInterval(() => {
      setCooldownSeconds((prev) => Math.max(0, prev - 1));
    }, 1000);

    return () => {
      window.clearInterval(timerId);
    };
  }, [cooldownSeconds]);

  const handleFileChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setError('Please upload a valid image file');
      return;
    }

    setError(null);
    setResult(null);
    
    const reader = new FileReader();
    reader.onload = (event) => {
      setImage(event.target?.result as string);
    };
    reader.readAsDataURL(file);
  }, []);

  const handleSaveApiKey = () => {
    if (tempApiKey.trim()) {
      setApiKey(tempApiKey.trim());
      localStorage.setItem('geminiApiKey', tempApiKey.trim());
      setShowApiDialog(false);
      setTempApiKey('');
    }
  };

  const handleAnalyze = useCallback(async () => {
    if (!image) return;

    if (cooldownSeconds > 0) {
      setError(`Please wait ${cooldownSeconds} seconds before trying again.`);
      return;
    }
    
    if (!apiKey) {
      setShowApiDialog(true);
      return;
    }
    
    setIsAnalyzing(true);
    setError(null);
    
    try {
      const analysisResult = await analyzeWithGemini(image, apiKey);
      setResult(analysisResult);
    } catch (err: any) {
      if (err instanceof RateLimitError) {
        setCooldownSeconds(err.retryAfterSeconds);
      }
      setError(err.message || 'Failed to analyze the image. Please try again.');
    } finally {
      setIsAnalyzing(false);
    }
  }, [image, apiKey, cooldownSeconds]);

  const handleReset = useCallback(() => {
    setImage(null);
    setResult(null);
    setError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }, []);

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 p-4 md:p-8">
      <div className="max-w-2xl mx-auto">
        {/* Header */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 bg-red-500 rounded-full mb-4 shadow-lg">
            <Heart className="w-8 h-8 text-white" />
          </div>
          <h1 className="text-3xl md:text-4xl font-bold text-gray-800 mb-2">
            Blood Pressure Scanner
          </h1>
          <p className="text-gray-600">
            Upload a photo of your blood pressure monitor to get instant AI analysis
          </p>
        </div>

        {/* API Key Status */}
        <Card className="mb-4 shadow-md">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className={`w-10 h-10 rounded-full flex items-center justify-center ${apiKey ? 'bg-green-100' : 'bg-yellow-100'}`}>
                  <Key className={`w-5 h-5 ${apiKey ? 'text-green-600' : 'text-yellow-600'}`} />
                </div>
                <div>
                  <p className="font-medium text-gray-800">
                    {apiKey ? 'Gemini API Key Configured' : 'API Key Required'}
                  </p>
                  <p className="text-sm text-gray-500">
                    {apiKey ? 'Ready to analyze images' : 'Get a free API key from Google'}
                  </p>
                </div>
              </div>
              <Button 
                variant="outline" 
                size="sm"
                onClick={() => {
                  setTempApiKey(apiKey);
                  setShowApiDialog(true);
                }}
              >
                {apiKey ? 'Change' : 'Set Key'}
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Main Card */}
        <Card className="shadow-xl border-0">
          <CardHeader className="bg-gradient-to-r from-red-500 to-pink-500 text-white rounded-t-lg">
            <CardTitle className="flex items-center gap-2 text-xl">
              <Activity className="w-5 h-5" />
              Scan Your Blood Pressure
            </CardTitle>
          </CardHeader>
          
          <CardContent className="p-6">
            {/* Upload Area */}
            {!image && (
              <div 
                className="border-2 border-dashed border-gray-300 rounded-xl p-8 text-center hover:border-red-400 hover:bg-red-50 transition-all cursor-pointer"
                onClick={() => fileInputRef.current?.click()}
              >
                <div className="flex flex-col items-center gap-4">
                  <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center">
                    <Upload className="w-8 h-8 text-red-500" />
                  </div>
                  <div>
                    <p className="text-lg font-medium text-gray-700">
                      Click to upload an image
                    </p>
                    <p className="text-sm text-gray-500 mt-1">
                      Take a clear photo of your blood pressure monitor screen
                    </p>
                  </div>
                  <Button variant="outline" className="mt-2">
                    <Camera className="w-4 h-4 mr-2" />
                    Select Image
                  </Button>
                </div>
              </div>
            )}

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="hidden"
            />

            {/* Preview */}
            {image && (
              <div className="space-y-4">
                <div className="relative rounded-xl overflow-hidden border border-gray-200">
                  <img 
                    src={image} 
                    alt="Blood pressure monitor" 
                    className="w-full max-h-64 object-contain bg-gray-50"
                  />
                </div>
                
                {!result && !isAnalyzing && (
                  <div className="space-y-2">
                    <div className="flex gap-3">
                      <Button 
                        onClick={handleAnalyze}
                        disabled={cooldownSeconds > 0}
                        className="flex-1 bg-red-500 hover:bg-red-600 disabled:bg-red-300"
                      >
                        <Activity className="w-4 h-4 mr-2" />
                        {cooldownSeconds > 0
                          ? `Try again in ${cooldownSeconds}s`
                          : (apiKey ? 'Analyze with AI' : 'Set API Key First')}
                      </Button>
                      <Button 
                        variant="outline"
                        onClick={handleReset}
                      >
                        Reset
                      </Button>
                    </div>
                    {cooldownSeconds > 0 && (
                      <p className="text-xs text-amber-700">
                        Cooldown active to prevent rate-limit errors. Please wait before retrying.
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Loading */}
            {isAnalyzing && (
              <div className="text-center py-8">
                <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4 animate-pulse">
                  <Activity className="w-8 h-8 text-red-500" />
                </div>
                <p className="text-lg font-medium text-gray-700 mb-2">
                  AI is analyzing your blood pressure monitor...
                </p>
                <Progress value={60} className="w-48 mx-auto" />
              </div>
            )}

            {/* Error */}
            {error && (
              <Alert variant="destructive" className="mt-4">
                <AlertCircle className="w-4 h-4" />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            {/* Results */}
            {result && (
              <div className="mt-6 space-y-4">
                <div className={`p-6 rounded-xl border-2 ${getCategoryColor(result.category)}`}>
                  <div className="flex items-center gap-3 mb-4">
                    {result.category === 'normal' ? (
                      <CheckCircle className="w-8 h-8 text-green-600" />
                    ) : result.category === 'crisis' ? (
                      <AlertCircle className="w-8 h-8 text-red-700" />
                    ) : (
                      <AlertCircle className="w-8 h-8" />
                    )}
                    <div>
                      <p className="text-sm opacity-75">AI Analysis Result</p>
                      <p className="text-xl font-bold">{getCategoryLabel(result.category)}</p>
                    </div>
                  </div>
                  
                  <div className="grid grid-cols-3 gap-4 mb-4">
                    <div className="text-center p-3 bg-white/50 rounded-lg">
                      <p className="text-2xl font-bold">{result.systolic}</p>
                      <p className="text-xs opacity-75">Systolic (mmHg)</p>
                    </div>
                    <div className="text-center p-3 bg-white/50 rounded-lg">
                      <p className="text-2xl font-bold">{result.diastolic}</p>
                      <p className="text-xs opacity-75">Diastolic (mmHg)</p>
                    </div>
                    <div className="text-center p-3 bg-white/50 rounded-lg">
                      <p className="text-2xl font-bold">{result.pulse || '--'}</p>
                      <p className="text-xs opacity-75">Pulse (bpm)</p>
                    </div>
                  </div>
                  
                  <p className="text-sm leading-relaxed">{result.message}</p>
                </div>

                <Alert className="bg-blue-50 border-blue-200">
                  <Info className="w-4 h-4 text-blue-600" />
                  <AlertDescription className="text-blue-800 text-sm">
                    <strong>Note:</strong> AI analysis may not be 100% accurate. Always verify readings manually and consult a healthcare professional for medical advice.
                  </AlertDescription>
                </Alert>

                <Button 
                  onClick={handleReset}
                  variant="outline"
                  className="w-full"
                >
                  Scan Another
                </Button>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Info Section */}
        <div className="mt-8 grid grid-cols-1 md:grid-cols-2 gap-4">
          <Card className="shadow-md">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold text-gray-700 flex items-center gap-2">
                <Info className="w-4 h-4" />
                Blood Pressure Categories
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-0">
              <ul className="text-xs space-y-2 text-gray-600">
                <li className="flex justify-between">
                  <span>Normal</span>
                  <span className="font-medium">&lt; 120 / &lt; 80</span>
                </li>
                <li className="flex justify-between">
                  <span>Elevated</span>
                  <span className="font-medium">120-129 / &lt; 80</span>
                </li>
                <li className="flex justify-between">
                  <span>High Stage 1</span>
                  <span className="font-medium">130-139 / 80-89</span>
                </li>
                <li className="flex justify-between">
                  <span>High Stage 2</span>
                  <span className="font-medium">140+ / 90+</span>
                </li>
                <li className="flex justify-between text-red-600">
                  <span>Crisis</span>
                  <span className="font-medium">180+ / 120+</span>
                </li>
              </ul>
            </CardContent>
          </Card>

          <Card className="shadow-md">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold text-gray-700 flex items-center gap-2">
                <Heart className="w-4 h-4" />
                Tips for Accurate Reading
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-0">
              <ul className="text-xs space-y-2 text-gray-600">
                <li>• Sit quietly for 5 minutes before measuring</li>
                <li>• Keep your arm at heart level</li>
                <li>• Avoid caffeine, exercise, or smoking 30 min prior</li>
                <li>• Take 2-3 readings and average them</li>
                <li>• Measure at the same time each day</li>
              </ul>
            </CardContent>
          </Card>
        </div>

        {/* Footer */}
        <p className="text-center text-xs text-gray-500 mt-8">
          Powered by Google Gemini AI • Free tier: 60 requests/minute
        </p>
      </div>

      {/* API Key Dialog */}
      <Dialog open={showApiDialog} onOpenChange={setShowApiDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Key className="w-5 h-5" />
              Set Gemini API Key
            </DialogTitle>
            <DialogDescription>
              Get a free API key from Google AI Studio to use this app.
            </DialogDescription>
          </DialogHeader>
          
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">Gemini API Key</label>
              <Input
                type="password"
                placeholder="Enter your API key..."
                value={tempApiKey}
                onChange={(e) => setTempApiKey(e.target.value)}
              />
              <p className="text-xs text-gray-500">
                Your API key is stored locally in your browser and never sent to our servers.
              </p>
            </div>
            
            <Alert className="bg-blue-50 border-blue-200">
              <Info className="w-4 h-4 text-blue-600" />
              <AlertDescription className="text-blue-800 text-xs">
                <strong>How to get a free API key:</strong>
                <ol className="list-decimal ml-4 mt-1 space-y-1">
                  <li>Go to Google AI Studio</li>
                  <li>Sign in with your Google account</li>
                  <li>Click &quot;Get API key&quot;</li>
                  <li>Create a new API key (it&apos;s free!)</li>
                </ol>
              </AlertDescription>
            </Alert>
          </div>
          
          <div className="flex gap-3">
            <Button
              variant="outline"
              className="flex-1"
              onClick={() => window.open('https://aistudio.google.com/app/apikey', '_blank')}
            >
              <ExternalLink className="w-4 h-4 mr-2" />
              Get Free Key
            </Button>
            <Button 
              className="flex-1 bg-red-500 hover:bg-red-600"
              onClick={handleSaveApiKey}
              disabled={!tempApiKey.trim()}
            >
              Save Key
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
