import { NextRequest, NextResponse } from 'next/server';
import { BedrockRuntimeClient, InvokeModelWithResponseStreamCommand } from '@aws-sdk/client-bedrock-runtime';
import weaviateClient from '../../../lib/weaviate';
import { readFileSync } from 'fs';
import { join } from 'path';
import Anthropic from '@anthropic-ai/sdk';

interface Step {
  stepNumber: number;
  imageUrl: string;
  description: string;
}

interface Instructions {
  steps: Step[];
}

export async function POST(request: NextRequest) {
  try {
    // Parse the request body to get the user's question and current step
    const { question, currentStep } = await request.json();

    if (!question) {
      return NextResponse.json({ error: 'Question is required' }, { status: 400 });
    }

    // Step 1: Retrieve context - try Weaviate first, fallback to local data
    let context = '';
    let useWeaviate = false;
    
    try {
      const result = await weaviateClient.collections
        .get('LegoInstruction')
        .query.nearText(question, {
          limit: 1,
          returnMetadata: ['score'],
        });

      if (result.objects.length > 0) {
        context = result.objects[0].properties.description as string;
        useWeaviate = true;
      } else {
        context = 'No relevant instruction found.';
      }
    } catch (weaviateError) {
      console.log('Weaviate not available, using local instruction data');
      useWeaviate = false;
    }

    // Fallback: Use local instruction data
    if (!useWeaviate) {
      try {
        const instructionsPath = join(process.cwd(), 'data', 'instructions.json');
        const instructionsData: Instructions = JSON.parse(readFileSync(instructionsPath, 'utf8'));
        
        const currentStepNum = currentStep !== undefined ? currentStep + 1 : 1; // Convert 0-based to 1-based
        const currentStepData = instructionsData.steps.find(step => step.stepNumber === currentStepNum);
        
        // Create comprehensive context with all steps and highlight current step
        let allStepsContext = "Here are all the Lego car building steps:\n\n";
        instructionsData.steps.forEach(step => {
          const isCurrentStep = step.stepNumber === currentStepNum;
          allStepsContext += `Step ${step.stepNumber}${isCurrentStep ? ' (CURRENT STEP)' : ''}: ${step.description}\n`;
        });
        
        context = allStepsContext;
      } catch (localError) {
        console.error('Error reading local instructions:', localError);
        context = 'Unable to retrieve instructions at this time.';
      }
    }

    // Step 2: Create prompt for AWS Bedrock
    const prompt = `Human: You are a helpful Lego building tutor. Based on these building instructions:

${context}

Please answer this question: "${question}"

Be helpful, encouraging, and keep your answer to one or two sentences. Focus on the specific step or part they're asking about.`;

    // Step 3: Try AWS Bedrock first, fallback to Anthropic direct API
    let useBedrock = true;
    let bedrockError: any = null;

    try {
      // Initialize AWS Bedrock client
      const bedrockClient = new BedrockRuntimeClient({
        region: process.env.AWS_REGION || 'us-west-2',
        credentials: {
          accessKeyId: process.env.AWS_ACCESS_KEY_ID!,
          secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY!,
        },
      });

      // Create command for streaming response
      const command = new InvokeModelWithResponseStreamCommand({
        modelId: 'anthropic.claude-3-haiku-20240307-v1:0',
        contentType: 'application/json',
        accept: 'application/json',
        body: JSON.stringify({
          anthropic_version: 'bedrock-2023-05-31',
          max_tokens: 200,
          messages: [
            {
              role: 'user',
              content: prompt
            }
          ]
        }),
      });

      // Execute command and stream response
      const response = await bedrockClient.send(command);
      
      if (!response.body) {
        throw new Error('No response body from Bedrock');
      }

      // Create streaming response
      const stream = new ReadableStream({
        async start(controller) {
          try {
            for await (const chunk of response.body!) {
              if (chunk.chunk?.bytes) {
                const chunkData = JSON.parse(new TextDecoder().decode(chunk.chunk.bytes));
                
                if (chunkData.type === 'content_block_delta' && chunkData.delta?.text) {
                  controller.enqueue(new TextEncoder().encode(chunkData.delta.text));
                }
                
                if (chunkData.type === 'message_stop') {
                  controller.close();
                  return;
                }
              }
            }
            controller.close();
          } catch (streamError) {
            console.error('Stream error:', streamError);
            controller.error(streamError);
          }
        },
      });

      return new Response(stream, {
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'no-cache',
          'Connection': 'keep-alive',
        },
      });

    } catch (error) {
      console.log('AWS Bedrock failed, falling back to Anthropic direct API:', error);
      useBedrock = false;
      bedrockError = error;
    }

    // Fallback: Use Anthropic direct API
    if (!useBedrock) {
      try {
        const anthropic = new Anthropic({
          apiKey: process.env.ANTHROPIC_API_KEY!,
        });

        const stream = await anthropic.messages.create({
          model: 'claude-3-haiku-20240307',
          max_tokens: 200,
          messages: [
            {
              role: 'user',
              content: prompt
            }
          ],
          stream: true,
        });

        // Create streaming response for Anthropic
        const readableStream = new ReadableStream({
          async start(controller) {
            try {
              for await (const chunk of stream) {
                if (chunk.type === 'content_block_delta' && chunk.delta?.type === 'text_delta') {
                  controller.enqueue(new TextEncoder().encode(chunk.delta.text));
                }
                
                if (chunk.type === 'message_stop') {
                  controller.close();
                  return;
                }
              }
              controller.close();
            } catch (streamError) {
              console.error('Anthropic stream error:', streamError);
              controller.error(streamError);
            }
          },
        });

        return new Response(readableStream, {
          headers: {
            'Content-Type': 'text/plain; charset=utf-8',
            'Cache-Control': 'no-cache',
            'Connection': 'keep-alive',
          },
        });

      } catch (anthropicError) {
        console.error('Both AWS Bedrock and Anthropic failed:', { bedrockError, anthropicError });
        throw new Error('All AI services are currently unavailable');
      }
    }

  } catch (error) {
    console.error('Error in API route:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
