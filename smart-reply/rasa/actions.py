import logging
from typing import Any, Dict, List, Text

from rasa_sdk import Action, Tracker
from rasa_sdk.events import SlotSet, EventType
from rasa_sdk.executor import CollectingDispatcher
from rasa_sdk.forms import FormValidationAction

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Mock / Placeholder database helpers
# In production, replace these with Firebase Admin SDK calls
# ---------------------------------------------------------------------------

FIREBASE_MOCK = {
    "ORD-001": {"status": "In Transit", "eta": "2025-01-15 18:30", "amount": 185.50},
    "ORD-002": {"status": "Delivered", "eta": "2025-01-14 14:00", "amount": 95.00},
    "ORD-003": {"status": "Pending", "eta": "N/A", "amount": 220.00},
}


def _query_firestore(collection: str, doc_id: str) -> Dict[str, Any]:
    try:
        # from google.cloud import firestore
        # db = firestore.Client()
        # doc = db.collection(collection).document(doc_id).get()
        # return doc.to_dict() or {}
        return FIREBASE_MOCK.get(doc_id, {})
    except Exception as e:
        logger.error(f"Firestore query failed: {e}")
        return {}


def _write_firestore(collection: str, doc_id: str, data: Dict[str, Any]) -> bool:
    try:
        # db.collection(collection).document(doc_id).set(data)
        logger.info(f"WRITE to firestore/{collection}/{doc_id}: {data}")
        return True
    except Exception as e:
        logger.error(f"Firestore write failed: {e}")
        return False


# ---------------------------------------------------------------------------
# Custom Actions
# ---------------------------------------------------------------------------


class ActionCheckOrderStatus(Action):
    def name(self) -> Text:
        return "action_check_order_status"

    def run(
        self, dispatcher: CollectingDispatcher, tracker: Tracker, domain: Dict
    ) -> List[EventType]:
        order_id = tracker.get_slot("order_id")
        if not order_id:
            dispatcher.utter_message(text="I need an order ID to check the status.")
            return [SlotSet("requested_slot", "order_id")]

        order = _query_firestore("orders", order_id)
        if not order:
            dispatcher.utter_message(
                text=f"I couldn't find order {order_id}. Please double-check the ID and try again."
            )
            return []

        status = order.get("status", "Unknown")
        eta = order.get("eta", "N/A")

        dispatcher.utter_message(
            text=f"Order {order_id} is currently: {status}.\n"
            f"Estimated delivery: {eta}.\n\n"
            f"Track live: https://mthwesidelivery.co.za/track/{order_id}"
        )

        return [
            SlotSet("order_id", order_id),
            SlotSet("requested_slot", None),
        ]


class ActionGetDeliveryETA(Action):
    def name(self) -> Text:
        return "action_get_delivery_eta"

    def run(
        self, dispatcher: CollectingDispatcher, tracker: Tracker, domain: Dict
    ) -> List[EventType]:
        order_id = tracker.get_slot("order_id")
        if not order_id:
            dispatcher.utter_message(text="Please provide your order ID.")
            return [SlotSet("requested_slot", "order_id")]

        order = _query_firestore("orders", order_id)
        if not order:
            dispatcher.utter_message(text=f"Could not find order {order_id}.")
            return []

        eta = order.get("eta", "No ETA available")
        dispatcher.utter_message(
            text=f"Your delivery for order {order_id} is estimated to arrive at {eta}."
        )
        return [SlotSet("requested_slot", None)]


class ActionEscalateToHuman(Action):
    def name(self) -> Text:
        return "action_escalate_to_human"

    def run(
        self, dispatcher: CollectingDispatcher, tracker: Tracker, domain: Dict
    ) -> List[EventType]:
        import uuid

        ticket_id = f"TKT-{uuid.uuid4().hex[:8].upper()}"
        order_id = tracker.get_slot("order_id") or "N/A"
        intent = tracker.latest_message.intent.get("name", "unknown")

        ticket_data = {
            "ticketId": ticket_id,
            "customerId": tracker.sender_id,
            "orderId": order_id,
            "intent": intent,
            "status": "open",
            "priority": "normal",
            "source": "rasa_smart_reply",
            "createdAt": __import__("datetime").datetime.now().isoformat(),
        }

        success = _write_firestore("supportTickets", ticket_id, ticket_data)
        if not success:
            dispatcher.utter_message(
                text="I'm having trouble creating a ticket. Please contact us directly at support@mthwesidelivery.co.za."
            )
            return []

        dispatcher.utter_message(
            text=f"Ticket {ticket_id} created. A support agent will be with you shortly. "
            f"We'll follow up via email and SMS."
        )

        return [
            SlotSet("ticket_created", True),
            SlotSet("escalated", True),
            SlotSet("requested_slot", None),
        ]


class ActionProcessRefund(Action):
    def name(self) -> Text:
        return "action_process_refund"

    def run(
        self, dispatcher: CollectingDispatcher, tracker: Tracker, domain: Dict
    ) -> List[EventType]:
        order_id = tracker.get_slot("order_id")
        if not order_id:
            dispatcher.utter_message(text="I need your order ID to process a refund.")
            return [SlotSet("requested_slot", "order_id")]

        order = _query_firestore("orders", order_id)
        if not order:
            dispatcher.utter_message(text=f"Could not find order {order_id}.")
            return []

        amount = order.get("amount", 0)

        refund_data = {
            "orderId": order_id,
            "amount": amount,
            "status": "pending",
            "initiatedAt": __import__("datetime").datetime.now().isoformat(),
            "method": "original_payment",
        }
        _write_firestore("refunds", f"REF-{order_id}", refund_data)

        dispatcher.utter_message(
            text=f"Your refund for order {order_id} of R{amount:.2f} has been initiated. "
            f"You'll receive confirmation via email within 24 hours."
        )

        return [SlotSet("requested_slot", None)]


class ActionCancelOrder(Action):
    def name(self) -> Text:
        return "action_cancel_order"

    def run(
        self, dispatcher: CollectingDispatcher, tracker: Tracker, domain: Dict
    ) -> List[EventType]:
        order_id = tracker.get_slot("order_id")
        if not order_id:
            dispatcher.utter_message(text="I need an order ID to cancel.")
            return [SlotSet("requested_slot", "order_id")]

        # Check cancellation window (mock: cancel if status is pending)
        order = _query_firestore("orders", order_id)
        if order.get("status") != "Pending":
            dispatcher.utter_message(
                text=f"Sorry, order {order_id} is already {order.get('status')} and cannot be cancelled. "
                f"Please contact support for assistance."
            )
            return []

        _write_firestore(
            "orders",
            order_id,
            {"status": "cancelled", "cancelledAt": __import__("datetime").datetime.now().isoformat()},
        )
        dispatcher.utter_message(
            text=f"Order {order_id} has been cancelled successfully. "
            f"A confirmation email has been sent."
        )

        return [SlotSet("requested_slot", None)]


class ActionHandleDeliveryIssue(Action):
    def name(self) -> Text:
        return "action_handle_delivery_issue"

    def run(
        self, dispatcher: CollectingDispatcher, tracker: Tracker, domain: Dict
    ) -> List[EventType]:
        import uuid

        order_id = tracker.get_slot("order_id") or "N/A"
        ticket_id = f"ISS-{uuid.uuid4().hex[:8].upper()}"

        issue_data = {
            "ticketId": ticket_id,
            "orderId": order_id,
            "customerId": tracker.sender_id,
            "type": "delivery_issue",
            "status": "open",
            "source": "rasa_smart_reply",
            "createdAt": __import__("datetime").datetime.now().isoformat(),
        }
        _write_firestore("supportTickets", ticket_id, issue_data)

        dispatcher.utter_message(
            text=f"I've logged your delivery issue as ticket {ticket_id}. "
            f"A support agent will review it and get back to you within 2 hours."
        )

        return [
            SlotSet("ticket_created", True),
            SlotSet("requested_slot", None),
        ]


class ActionHandlePaymentFailed(Action):
    def name(self) -> Text:
        return "action_handle_payment_failed"

    def run(
        self, dispatcher: CollectingDispatcher, tracker: Tracker, domain: Dict
    ) -> List[EventType]:
        dispatcher.utter_message(
            text="Here are some common solutions for payment failures:\n\n"
            "1. Check your card details are correct\n"
            "2. Ensure you have sufficient funds\n"
            "3. Try a different payment method\n"
            "4. Contact your bank to authorise the transaction\n\n"
            "If the issue persists, I can connect you with a support agent."
        )
        return []


class ActionDraftResponse(Action):
    def name(self) -> Text:
        return "action_draft_response"

    def run(
        self, dispatcher: CollectingDispatcher, tracker: Tracker, domain: Dict
    ) -> List[EventType]:
        confidence = tracker.latest_message.intent.get("confidence", 0.0)
        intent_name = tracker.latest_message.intent.get("name", "unknown")
        text = tracker.latest_message.text

        draft_data = {
            "originalText": text,
            "matchedIntent": intent_name,
            "confidence": confidence,
            "agentReview": confidence < 0.8,
            "createdAt": __import__("datetime").datetime.now().isoformat(),
        }
        draft_id = f"DRAFT-{__import__('uuid').uuid4().hex[:8].upper()}"
        _write_firestore("smartReplyDrafts", draft_id, draft_data)

        logger.info(f"Draft created: {draft_id} | Intent: {intent_name} | Confidence: {confidence}")

        if confidence < 0.5:
            dispatcher.utter_message(
                text="I'm not confident about answering this. Let me transfer you to a human agent."
            )
        elif confidence < 0.8:
            dispatcher.utter_message(
                text="I've drafted a response for our team to review before sending. "
                "An agent will be with you shortly."
            )

        return [SlotSet("confidence", confidence)]


# ---------------------------------------------------------------------------
# Form Validations
# ---------------------------------------------------------------------------


class ValidateOrderStatusForm(FormValidationAction):
    def name(self) -> Text:
        return "validate_order_status_form"

    async def required_slots(
        self,
        slots_mapped_in_domain: List[Text],
        dispatcher: CollectingDispatcher,
        tracker: Tracker,
        domain: Dict,
    ) -> List[Text]:
        return ["order_id"]

    async def extract_order_id(
        self, dispatcher: CollectingDispatcher, tracker: Tracker, domain: Dict
    ) -> Dict[Text, Any]:
        entities = tracker.latest_message.entities
        for e in entities:
            if e["entity"] == "order_id":
                return {"order_id": e["value"]}
        return {"order_id": None}

    async def validate_order_id(
        self,
        value: Text,
        dispatcher: CollectingDispatcher,
        tracker: Tracker,
        domain: Dict,
    ) -> Dict[Text, Any]:
        if value and value.startswith("ORD-"):
            return {"order_id": value}
        dispatcher.utter_message(
            text="Order IDs usually start with 'ORD-'. Please check and provide the correct ID."
        )
        return {"order_id": None}
