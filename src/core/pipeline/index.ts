export {
  analyzeSlidePages,
  createGeminiSlidesAnalyzerClient,
  type SlidesAnalyzerClientLike,
  type SlidesBatchRequest,
  type SlidesBatchResponse,
} from './slides-analyzer.js';

export {
  SYNTHESIS_PROMPT_VERSION,
  SYNTHESIS_SYSTEM_INSTRUCTION,
  buildSynthesisPrompt,
  createGeminiSynthesisClient,
  synthesizeLectureGuide,
  type SynthesisClientLike,
  type SynthesisInput,
  type SynthesisRequest,
  type SynthesisResponse,
} from './synthesizer.js';

export {
  buildObsidianAssetsForSession,
  runSessionPipeline,
  type PipelineDependencies,
  type PipelineStageName,
  type RunPipelineOptions,
  type RunPipelineResult,
} from './orchestrator.js';
