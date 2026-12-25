//! Quit from the tray, and ask first when that would interrupt something.
//!
//! The question is a native dialog, because the workspace window can be hidden
//! or stuck. Session end and other exits don't ask.

use super::AppState;
use crate::backend::Unfinished;
use gtk::prelude::*;
use std::{
    cell::RefCell,
    sync::{atomic::Ordering, Arc},
};
use tauri::{AppHandle, Manager};

thread_local! {
    /// The open question. GTK objects belong to the main thread.
    static QUESTION: RefCell<Option<gtk::MessageDialog>> = const { RefCell::new(None) };
}

/// Quit now, or show the question. Call this on the main thread.
pub fn request_quit(app: &AppHandle) {
    let open = QUESTION.with_borrow(|question| {
        question.as_ref().inspect(|question| question.present());
        question.is_some()
    });
    let state = app.state::<AppState>();
    // Nothing can be running while Harness is stopped or still starting.
    if state.port.load(Ordering::SeqCst) == 0 {
        app.exit(0);
        return;
    }
    if open || state.quit_requested.swap(true, Ordering::SeqCst) {
        return;
    }
    let backend = Arc::clone(&state.backend);
    let app = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let unfinished = backend
            .lock()
            .map(|mut backend| backend.unfinished())
            .unwrap_or_default();
        let asking = app.clone();
        let _ = app.run_on_main_thread(move || {
            asking
                .state::<AppState>()
                .quit_requested
                .store(false, Ordering::SeqCst);
            match explanation(unfinished) {
                Some(explanation) => ask(&asking, explanation),
                None => asking.exit(0),
            }
        });
    });
}

fn explanation(unfinished: Unfinished) -> Option<&'static str> {
    match (unfinished.tasks, unfinished.reminders) {
        (true, true) => Some("A task is still running and a reminder is set. Quitting stops the task, and the reminder won’t come."),
        (true, false) => Some("A task is still running. Quitting stops it."),
        (false, true) => Some("A reminder is set. It won’t come after you quit."),
        (false, false) => None,
    }
}

fn ask(app: &AppHandle, explanation: &str) {
    let owner = app
        .get_webview_window("main")
        .filter(|window| window.is_visible().unwrap_or(false))
        .and_then(|window| window.gtk_window().ok());
    let question = gtk::MessageDialog::new(
        owner.as_ref(),
        gtk::DialogFlags::empty(),
        gtk::MessageType::Warning,
        gtk::ButtonsType::None,
        "Quit DeepSeek Harness?",
    );
    question.set_title("Quit DeepSeek Harness");
    question.set_secondary_text(Some(explanation));
    question.add_button("Cancel", gtk::ResponseType::Cancel);
    question.add_button("Quit", gtk::ResponseType::Accept);
    question.set_default_response(gtk::ResponseType::Cancel);
    let app = app.clone();
    question.connect_response(move |question, response| {
        QUESTION.take();
        // SAFETY: nothing uses the dialog after its answer.
        unsafe { question.destroy() };
        if response == gtk::ResponseType::Accept {
            app.exit(0);
        }
    });
    question.show_all();
    question.present();
    QUESTION.set(Some(question));
}
