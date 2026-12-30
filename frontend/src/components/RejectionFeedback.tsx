import { Button, Card, Group, Modal, Stack, Text, Textarea, Title } from "@mantine/core";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import type { ApplicationRow } from "../api/client";
import { useMoveApplication, useSaveRejectionFeedback } from "../api/hooks";
import { stageName } from "../utils/stageName";

/** The stage that takes rejection feedback, by its id (the API's rule too), whatever it's called. */
export const REJECTED = "rejected";

type Rejectable = Pick<ApplicationRow, "id" | "company_name" | "role_title" | "stage" | "rejection_feedback">;

/** Told when the dialog opens and closes: the quick view then leaves Escape to it, or both would close. */
type OnDialog = (open: boolean) => void;

/** What they said, in a box. Nothing is saved until you confirm; if saving fails, what you typed is still here. */
function FeedbackModal({
  app,
  title,
  label,
  confirm,
  loading,
  onSave,
  onClose,
  onDialog,
}: {
  app: Rejectable;
  title: string;
  label: string;
  confirm: string;
  loading: boolean;
  onSave: (text: string) => void;
  onClose: () => void;
  onDialog?: OnDialog;
}) {
  const { t } = useTranslation(["applications", "common"]);
  const [text, setText] = useState(app.rejection_feedback ?? "");
  useEffect(() => {
    onDialog?.(true);
    return () => onDialog?.(false);
  }, [onDialog]);
  return (
    <Modal
      opened
      onClose={onClose}
      title={title}
      size="lg"
      closeOnEscape={!loading}
      closeOnClickOutside={!loading}
      withCloseButton={!loading}
    >
      <Stack>
        <Text size="sm" c="dimmed">
          {t("rejection.where", { company: app.company_name, role: app.role_title })}
        </Text>
        <Textarea
          label={label}
          placeholder={t("rejection.placeholder")}
          autosize
          minRows={4}
          maxRows={16}
          data-autofocus
          value={text}
          onChange={(e) => setText(e.currentTarget.value)}
        />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose} disabled={loading}>
            {t("common:actions.cancel")}
          </Button>
          <Button loading={loading} onClick={() => onSave(text)}>
            {confirm}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

/** Moving an application to Rejected, with somewhere to put their feedback. It only moves when you confirm. */
export function RejectModal({
  app,
  stage, // Rejected's name in the workflow
  onMoved,
  onClose,
  onDialog,
}: {
  app: Rejectable;
  stage: string;
  onMoved?: () => void;
  onClose: () => void;
  onDialog?: OnDialog;
}) {
  const { t } = useTranslation("applications");
  const move = useMoveApplication();
  return (
    <FeedbackModal
      app={app}
      title={t("rejection.moveTitle", { stage: stageName({ id: REJECTED, name: stage }) })}
      label={t("rejection.labelOptional")}
      confirm={t("rejection.move", { stage: stageName({ id: REJECTED, name: stage }) })}
      loading={move.isPending}
      onClose={onClose}
      onDialog={onDialog}
      onSave={(text) =>
        move.mutate(
          {
            id: app.id,
            to_stage: REJECTED,
            stageName: stage,
            // Emptying feedback from an earlier rejection clears it; with none before or now, it isn't sent.
            rejectionFeedback: text.trim() || app.rejection_feedback ? text : undefined,
          },
          {
            onSuccess: () => {
              onClose();
              onMoved?.();
            },
          },
        )
      }
    />
  );
}

/** Their feedback, as written, with Edit (or Add): for a rejected application, or any that has some. */
export function RejectionFeedbackCard({ app, onDialog }: { app: Rejectable; onDialog?: OnDialog }) {
  const { t } = useTranslation(["applications", "common"]);
  const save = useSaveRejectionFeedback();
  const [editing, setEditing] = useState(false);
  const feedback = app.rejection_feedback;
  // `editing` too: the dialog stays if the application changes stage underneath it.
  if (app.stage !== REJECTED && !feedback && !editing) return null;
  return (
    <Card withBorder>
      <Stack gap="sm">
        <Group justify="space-between">
          <Title order={4}>{t("rejection.title")}</Title>
          <Button
            size="compact-xs"
            variant="light"
            aria-label={feedback ? t("rejection.edit") : t("rejection.add")}
            onClick={() => setEditing(true)}
          >
            {feedback ? t("rejection.editAction") : t("rejection.addAction")}
          </Button>
        </Group>
        {feedback ? (
          <Text size="sm" style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
            {feedback}
          </Text>
        ) : (
          <Text size="sm" c="dimmed">
            {t("rejection.none")}
          </Text>
        )}
      </Stack>
      {editing && (
        <FeedbackModal
          app={app}
          title={feedback ? t("rejection.edit") : t("rejection.add")}
          label={t("rejection.label")}
          confirm={t("common:actions.save")}
          loading={save.isPending}
          onClose={() => setEditing(false)}
          onDialog={onDialog}
          onSave={(text) =>
            save.mutate({ id: app.id, feedback: text }, { onSuccess: () => setEditing(false) })
          }
        />
      )}
    </Card>
  );
}
