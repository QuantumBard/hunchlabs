import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main(): Promise<void> {
  const systemActorId = '00000000-0000-0000-0000-000000000001';

  await prisma.priceBook.upsert({
    where: {
      code_countryCode_currency_version: {
        code: 'INDIA_MVP_LAUNCH',
        countryCode: 'IN',
        currency: 'INR',
        version: 1,
      },
    },
    update: {},
    create: {
      code: 'INDIA_MVP_LAUNCH',
      countryCode: 'IN',
      currency: 'INR',
      version: 1,
      status: 'ACTIVE',
      effectiveFrom: new Date('2026-12-14T00:00:00.000Z'),
      createdById: systemActorId,
      items: {
        create: [
          {
            itemCode: 'BYOA_INTRO_TRIAL',
            name: 'Introductory BYOA Campaign',
            description: 'Up to 30 valid own-audience completions, basic summary',
            billingUnit: 'CAMPAIGN',
            unitPriceMinor: 0n,
            currency: 'INR',
          },
          {
            itemCode: 'BYOA_CAMPAIGN_LITE',
            name: 'BYOA Campaign Lite',
            description: 'Up to 100 valid own-audience completions, standard report',
            billingUnit: 'CAMPAIGN',
            unitPriceMinor: 49900n,
            currency: 'INR',
          },
          {
            itemCode: 'BYOA_CAMPAIGN_PLUS',
            name: 'BYOA Campaign Plus',
            description: 'Up to 300 valid own-audience completions, screeners/quotas & CSV',
            billingUnit: 'CAMPAIGN',
            unitPriceMinor: 99900n,
            currency: 'INR',
          },
          {
            itemCode: 'EXPERT_CAMPAIGN_REVIEW',
            name: 'Expert Campaign Review',
            description: 'Human review of objective, questions, bias and audience; one revision',
            billingUnit: 'ADD_ON',
            unitPriceMinor: 149900n,
            currency: 'INR',
          },
        ],
      },
    },
  });

  await prisma.experimentTemplate.upsert({
    where: { code: 'CONCEPT_TEST_V1' },
    update: {},
    create: {
      code: 'CONCEPT_TEST_V1',
      name: 'Product Concept Test',
      description: 'Test concept clarity, appeal, differentiation, and hesitation signals.',
      objective: 'CONCEPT_TEST',
      schemaVersion: 1,
      definition: {
        schemaVersion: 1,
        locale: 'en-IN',
        settings: {
          estimatedMinutes: 4,
          allowResume: true,
          randomiseQuestionOrder: false,
          oneResponsePerUser: true,
        },
        sections: [
          {
            key: 'concept_evaluation',
            title: 'Concept Evaluation',
            questions: [
              {
                key: 'concept_appeal',
                type: 'RATING',
                required: true,
                title: 'How appealing is this concept to you?',
                validation: { min: 1, max: 5 },
              },
              {
                key: 'hesitation_reason',
                type: 'LONG_TEXT',
                required: false,
                title: 'What would make you hesitate before trying this?',
                validation: { maxLength: 1000 },
              },
            ],
          },
        ],
      },
    },
  });
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
