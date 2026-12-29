-- CreateEnum
CREATE TYPE "CanvasPreset" AS ENUM ('COA_TREE', 'CASH_FLOW');

-- CreateEnum
CREATE TYPE "CanvasEdgeKind" AS ENUM ('HIERARCHY', 'CASH_FLOW', 'CUSTOM_ALLOCATION');

-- CreateTable
CREATE TABLE "SavedCanvasView" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "preset" "CanvasPreset" NOT NULL DEFAULT 'COA_TREE',
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "viewportX" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "viewportY" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "viewportZoom" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SavedCanvasView_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CanvasNodeState" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "viewId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "positionX" DOUBLE PRECISION NOT NULL,
    "positionY" DOUBLE PRECISION NOT NULL,
    "width" DOUBLE PRECISION,
    "height" DOUBLE PRECISION,
    "expanded" BOOLEAN NOT NULL DEFAULT false,
    "zIndex" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CanvasNodeState_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CanvasEdge" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "viewId" TEXT NOT NULL,
    "sourceAccountId" TEXT NOT NULL,
    "targetAccountId" TEXT NOT NULL,
    "kind" "CanvasEdgeKind" NOT NULL,
    "label" TEXT,
    "weight" DECIMAL(19,4),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CanvasEdge_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SavedCanvasView_organizationId_idx" ON "SavedCanvasView"("organizationId");

-- CreateIndex
CREATE INDEX "SavedCanvasView_organizationId_preset_idx" ON "SavedCanvasView"("organizationId", "preset");

-- CreateIndex
CREATE UNIQUE INDEX "SavedCanvasView_organizationId_name_key" ON "SavedCanvasView"("organizationId", "name");

-- CreateIndex
CREATE INDEX "CanvasNodeState_organizationId_idx" ON "CanvasNodeState"("organizationId");

-- CreateIndex
CREATE INDEX "CanvasNodeState_viewId_idx" ON "CanvasNodeState"("viewId");

-- CreateIndex
CREATE INDEX "CanvasNodeState_accountId_idx" ON "CanvasNodeState"("accountId");

-- CreateIndex
CREATE UNIQUE INDEX "CanvasNodeState_viewId_accountId_key" ON "CanvasNodeState"("viewId", "accountId");

-- CreateIndex
CREATE INDEX "CanvasEdge_organizationId_idx" ON "CanvasEdge"("organizationId");

-- CreateIndex
CREATE INDEX "CanvasEdge_viewId_idx" ON "CanvasEdge"("viewId");

-- CreateIndex
CREATE UNIQUE INDEX "CanvasEdge_viewId_sourceAccountId_targetAccountId_kind_key" ON "CanvasEdge"("viewId", "sourceAccountId", "targetAccountId", "kind");

-- AddForeignKey
ALTER TABLE "SavedCanvasView" ADD CONSTRAINT "SavedCanvasView_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CanvasNodeState" ADD CONSTRAINT "CanvasNodeState_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CanvasNodeState" ADD CONSTRAINT "CanvasNodeState_viewId_fkey" FOREIGN KEY ("viewId") REFERENCES "SavedCanvasView"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CanvasNodeState" ADD CONSTRAINT "CanvasNodeState_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CanvasEdge" ADD CONSTRAINT "CanvasEdge_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CanvasEdge" ADD CONSTRAINT "CanvasEdge_viewId_fkey" FOREIGN KEY ("viewId") REFERENCES "SavedCanvasView"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CanvasEdge" ADD CONSTRAINT "CanvasEdge_sourceAccountId_fkey" FOREIGN KEY ("sourceAccountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CanvasEdge" ADD CONSTRAINT "CanvasEdge_targetAccountId_fkey" FOREIGN KEY ("targetAccountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;
