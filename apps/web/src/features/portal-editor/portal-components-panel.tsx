"use client"

import type { EditionPortalDto, PortalBlockDto } from "@osutourney/contracts"
import { Button, Stack, Text, Toolbar } from "@osutourney/ui"
import { IconPlus } from "@tabler/icons-react"
import { newId } from "./portal-library"
import { cloneBlockDeep } from "./portal-tree"

type TFn = (key: string, vars?: Record<string, string | number>) => string
type PortalComponent = NonNullable<EditionPortalDto["components"]>[number]

export function PortalComponentsPanel({
  components,
  tournamentComponents = [],
  selectedBlock,
  t,
  onComponentsChange,
  onInsertInstance,
  onCreateFromSelection,
  onEditMaster,
  onCopyTournamentComponent,
  promptName,
}: {
  components: PortalComponent[]
  tournamentComponents?: PortalComponent[]
  selectedBlock: PortalBlockDto | null
  t: TFn
  onComponentsChange: (next: PortalComponent[]) => void
  onInsertInstance: (componentId: string, variantId?: string) => void
  onCreateFromSelection: (name: string) => void
  onEditMaster: (componentId: string, variantId?: string) => void
  onCopyTournamentComponent?: (component: PortalComponent) => void
  promptName: (title: string, defaultValue?: string) => Promise<string | null>
}) {
  async function createComponent() {
    if (!selectedBlock || selectedBlock.type === "instance") return
    const name = await promptName(
      t("dashboard:portal.componentName"),
      selectedBlock.name || selectedBlock.type,
    )
    if (!name?.trim()) return
    onCreateFromSelection(name.trim())
  }

  async function addVariant(component: PortalComponent) {
    const name = await promptName(t("dashboard:portal.variantName"), "Variant")
    if (!name?.trim() || !selectedBlock || selectedBlock.type === "instance") return
    const master = cloneBlockDeep(selectedBlock, newId)
    onComponentsChange(
      components.map((item) =>
        item.id === component.id
          ? {
              ...item,
              variants: [
                ...item.variants,
                { id: newId("variant"), name: name.trim(), master },
              ],
            }
          : item,
      ),
    )
  }

  return (
    <Stack spacing="tight" className="portal-editor__components">
      <Text muted>{t("dashboard:portal.createComponentHint")}</Text>
      <Toolbar>
        <Button
          size="sm"
          variant="secondary"
          disabled={!selectedBlock || selectedBlock.type === "instance"}
          onClick={() => void createComponent()}
        >
          <IconPlus size={16} aria-hidden />
          {t("dashboard:portal.createComponent")}
        </Button>
      </Toolbar>
      {!components.length ? (
        <Text muted>{t("dashboard:portal.componentsEmpty")}</Text>
      ) : (
        <ul className="portal-editor__library">
          {components.map((component) => (
            <li key={component.id}>
              <div className="portal-editor__library-item portal-editor__library-item--layout">
                <span className="portal-editor__library-item-main">
                  <strong>{component.name}</strong>
                </span>
                <Toolbar>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => onInsertInstance(component.id)}
                  >
                    {t("dashboard:portal.insertComponent")}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => onEditMaster(component.id)}
                  >
                    {t("dashboard:portal.editComponentMaster")}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={!selectedBlock || selectedBlock.type === "instance"}
                    onClick={() => void addVariant(component)}
                  >
                    {t("dashboard:portal.addVariant")}
                  </Button>
                </Toolbar>
                {component.variants.length ? (
                  <ul className="portal-editor__outline-list">
                    {component.variants.map((variant) => (
                      <li key={variant.id}>
                        <Toolbar>
                          <Text muted>{variant.name}</Text>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => onInsertInstance(component.id, variant.id)}
                          >
                            {t("dashboard:portal.insertComponent")}
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => onEditMaster(component.id, variant.id)}
                          >
                            {t("dashboard:portal.editComponentMaster")}
                          </Button>
                        </Toolbar>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}

      {onCopyTournamentComponent ? (
        <Stack spacing="tight">
          <Text className="portal-editor__inspector-type">
            {t("dashboard:portal.tournamentComponents")}
          </Text>
          {!tournamentComponents.length ? (
            <Text muted>{t("dashboard:portal.tournamentComponentsEmpty")}</Text>
          ) : (
            <ul className="portal-editor__library">
              {tournamentComponents.map((component) => (
                <li key={component.id}>
                  <div className="portal-editor__library-item portal-editor__library-item--layout">
                    <span className="portal-editor__library-item-main">
                      <strong>{component.name}</strong>
                    </span>
                    <Toolbar>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => onCopyTournamentComponent(component)}
                      >
                        {t("dashboard:portal.copyComponentToEdition")}
                      </Button>
                    </Toolbar>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Stack>
      ) : null}
    </Stack>
  )
}
