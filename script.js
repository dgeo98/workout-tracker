const workspaceStorage = new window.ProfileStorage({
    getItem: key => localStorage.getItem(key),
    setItem: (key, value) => localStorage.setItem(key, value)
});
let workspaceScope = null;
let hydratingWorkspace = false;
let workspaceSync = null;
let workspacePrevious = null;
const cloudEngine = window.CloudSync ? new window.CloudSync(workspaceStorage, acceptCloudState) : null;

const EXERCISE_LIBRARY = {
    Chest: [
        "Barbell Bench Press", "Dumbbell Bench Press",
        "Barbell Incline Bench Press", "Dumbbell Incline Bench Press",
        "Machine Chest Press", "Cable Chest Fly", "Dumbbell Chest Fly",
        "Bodyweight Push-Up", "Assisted Dip", "Bodyweight Dip"
    ],
    Back: [
        "Bodyweight Pull-Up", "Assisted Pull-Up", "Cable Lat Pulldown",
        "Cable Seated Row", "Machine Row", "Barbell Bent-Over Row",
        "Dumbbell One-Arm Row", "Barbell Deadlift",
        "Cable Straight-Arm Pulldown"
    ],
    Shoulders: [
        "Barbell Overhead Press", "Dumbbell Shoulder Press",
        "Machine Shoulder Press", "Dumbbell Lateral Raise",
        "Cable Lateral Raise", "Dumbbell Front Raise",
        "Machine Reverse Fly", "Cable Face Pull"
    ],
    Biceps: [
        "Barbell Biceps Curl", "Dumbbell Biceps Curl",
        "Dumbbell Hammer Curl", "Cable Biceps Curl",
        "Machine Preacher Curl", "EZ-Bar Preacher Curl",
        "Dumbbell Incline Curl"
    ],
    Triceps: [
        "Cable Triceps Pushdown", "Cable Overhead Triceps Extension",
        "Dumbbell Overhead Triceps Extension", "EZ-Bar Skull Crusher",
        "Machine Triceps Extension", "Bodyweight Bench Dip",
        "Close-Grip Barbell Bench Press"
    ],
    Quadriceps: [
        "Barbell Back Squat", "Barbell Front Squat",
        "Dumbbell Goblet Squat", "Machine Leg Press", "Machine Hack Squat",
        "Machine Leg Extension", "Dumbbell Bulgarian Split Squat",
        "Bodyweight Walking Lunge"
    ],
    "Hamstrings and Glutes": [
        "Barbell Romanian Deadlift", "Dumbbell Romanian Deadlift",
        "Machine Seated Leg Curl", "Machine Lying Leg Curl",
        "Barbell Hip Thrust", "Machine Hip Thrust", "Cable Pull-Through",
        "Machine Glute Kickback"
    ],
    Calves: [
        "Machine Standing Calf Raise", "Machine Seated Calf Raise",
        "Leg Press Calf Raise", "Bodyweight Calf Raise"
    ],
    Core: [
        "Cable Crunch", "Bodyweight Crunch", "Bodyweight Plank",
        "Hanging Leg Raise", "Captain's Chair Knee Raise",
        "Cable Wood Chop", "Ab Wheel Rollout"
    ]
};

let routines = [];
let workoutHistory = [];

let newRoutineExercises = [];
let editingRoutineId = null;
let activeWorkout = null;
let selectedExerciseHistory = "";
let selectedLibraryExercise = "";
let activeExerciseOptionIndex = -1;

/*
    PAGE ELEMENTS
*/

const tabButtons = document.querySelectorAll(".tab-button");
const pages = document.querySelectorAll(".page");

const goToRoutinesButton = document.querySelector(
    "#go-to-routines-button"
);

const noActiveWorkout = document.querySelector(
    "#no-active-workout"
);

const activeWorkoutContainer = document.querySelector(
    "#active-workout"
);

const activeWorkoutName = document.querySelector(
    "#active-workout-name"
);

const workoutStartTime = document.querySelector(
    "#workout-start-time"
);

const activeExercisesContainer = document.querySelector(
    "#active-exercises"
);

const finishWorkoutButton = document.querySelector(
    "#finish-workout-button"
);

const cancelWorkoutButton = document.querySelector(
    "#cancel-workout-button"
);

/*
    ROUTINE ELEMENTS
*/

const showRoutineFormButton = document.querySelector(
    "#show-routine-form-button"
);

const routineFormContainer = document.querySelector(
    "#routine-form-container"
);

const routineFormTitle = document.querySelector(
    "#routine-form-title"
);

const routineNameInput = document.querySelector(
    "#routine-name"
);

const exerciseSearchInput = document.querySelector(
    "#exercise-search"
);

const exerciseOptions = document.querySelector("#exercise-options");
const exerciseSelectorStatus = document.querySelector(
    "#exercise-selector-status"
);

const addExerciseButton = document.querySelector(
    "#add-exercise-button"
);

const newRoutineExercisesContainer = document.querySelector(
    "#new-routine-exercises"
);

const saveRoutineButton = document.querySelector(
    "#save-routine-button"
);

const cancelRoutineButton = document.querySelector(
    "#cancel-routine-button"
);

const routinesList = document.querySelector(
    "#routines-list"
);

/*
    HISTORY ELEMENTS
*/

const historyList = document.querySelector(
    "#history-list"
);

const clearHistoryButton = document.querySelector(
    "#clear-history-button"
);

const exerciseHistorySelect = document.querySelector(
    "#exercise-history-select"
);

const exerciseHistoryResults = document.querySelector(
    "#exercise-history-results"
);

/*
    TAB NAVIGATION
*/

tabButtons.forEach(function (button) {
    button.addEventListener("click", function () {
        showPage(button.dataset.page);
    });
});

goToRoutinesButton.addEventListener("click", function () {
    showPage("routines-page");
});

function showPage(pageId) {
    pages.forEach(function (page) {
        page.classList.remove("active-page");
    });

    tabButtons.forEach(function (button) {
        button.classList.remove("active");
    });

    document
        .querySelector(`#${pageId}`)
        .classList.add("active-page");

    document
        .querySelector(`[data-page="${pageId}"]`)
        .classList.add("active");

    if (pageId === "history-page") {
        renderHistory();
    }
}

/*
    CREATE AND EDIT ROUTINES
*/

showRoutineFormButton.addEventListener("click", function () {
    openNewRoutineForm();
});

cancelRoutineButton.addEventListener("click", function () {
    resetRoutineForm();
});

addExerciseButton.addEventListener("click", function () {
    addExerciseToRoutineForm();
});

exerciseSearchInput.addEventListener("input", function () {
    selectedLibraryExercise = "";
    addExerciseButton.disabled = true;
    setExerciseSelectorStatus("");
    renderExerciseOptions();
});

exerciseSearchInput.addEventListener("focus", renderExerciseOptions);

exerciseSearchInput.addEventListener("keydown", handleExerciseSelectorKeydown);

document.addEventListener("click", function (event) {
    if (!event.target.closest(".exercise-selector")) {
        closeExerciseOptions();
    }
});

function openNewRoutineForm() {
    editingRoutineId = null;
    newRoutineExercises = [];

    routineFormTitle.textContent = "Create Routine";
    saveRoutineButton.textContent = "Save Routine";

    routineNameInput.value = "";
    resetExerciseSelector();

    renderNewRoutineExercises();

    routineFormContainer.classList.remove("hidden");
    routineNameInput.focus();
    persistWorkspace();
}

function openEditRoutineForm(routineId) {
    const routine = routines.find(function (item) {
        return item.id === routineId;
    });

    if (!routine) {
        return;
    }

    editingRoutineId = routine.id;
    resetExerciseSelector();

    routineNameInput.value = routine.name;

    newRoutineExercises = routine.exercises.map(function (exercise) {
        return {
            id: exercise.id,
            name: exercise.name
        };
    });

    routineFormTitle.textContent = "Edit Routine";
    saveRoutineButton.textContent = "Save Changes";

    renderNewRoutineExercises();

    routineFormContainer.classList.remove("hidden");
    routineNameInput.focus();
    persistWorkspace();
}

function addExerciseToRoutineForm() {
    const exerciseName = selectedLibraryExercise;

    if (exerciseName === "") {
        setExerciseSelectorStatus("Select an exercise from the list.", true);
        return;
    }

    const isDuplicate = newRoutineExercises.some(function (exercise) {
        return exercise.name.toLowerCase() === exerciseName.toLowerCase();
    });

    if (isDuplicate) {
        setExerciseSelectorStatus(
            `${exerciseName} is already in this routine.`,
            true
        );
        return;
    }

    newRoutineExercises.push({
        id: createId(),
        name: exerciseName
    });

    resetExerciseSelector();
    exerciseSearchInput.focus();

    renderNewRoutineExercises();
    persistWorkspace();
}

function renderExerciseOptions() {
    const searchTerm = exerciseSearchInput.value.trim().toLowerCase();
    let matchingOptionCount = 0;

    exerciseOptions.innerHTML = "";

    Object.entries(EXERCISE_LIBRARY).forEach(function ([group, exercises]) {
        const matches = exercises.filter(function (exerciseName) {
            return exerciseName.toLowerCase().includes(searchTerm);
        });

        if (matches.length === 0) {
            return;
        }

        const groupContainer = document.createElement("div");
        const groupTitle = document.createElement("p");
        groupTitle.className = "exercise-option-group-title";
        groupTitle.textContent = group;
        groupContainer.appendChild(groupTitle);

        matches.forEach(function (exerciseName) {
            const option = document.createElement("button");
            const isAdded = newRoutineExercises.some(function (exercise) {
                return exercise.name.toLowerCase() === exerciseName.toLowerCase();
            });

            option.type = "button";
            option.className = "exercise-option";
            option.setAttribute("role", "option");
            option.dataset.exerciseName = exerciseName;
            option.textContent = isAdded ? `${exerciseName} (added)` : exerciseName;
            option.disabled = isAdded;
            option.addEventListener("click", function () {
                selectLibraryExercise(exerciseName);
            });
            groupContainer.appendChild(option);
            matchingOptionCount += 1;
        });

        exerciseOptions.appendChild(groupContainer);
    });

    if (matchingOptionCount === 0) {
        exerciseOptions.innerHTML = `
            <p class="exercise-option-empty">No matching exercises.</p>
        `;
    }

    activeExerciseOptionIndex = -1;
    exerciseOptions.classList.remove("hidden");
    exerciseSearchInput.setAttribute("aria-expanded", "true");
}

function selectLibraryExercise(exerciseName) {
    selectedLibraryExercise = exerciseName;
    exerciseSearchInput.value = exerciseName;
    addExerciseButton.disabled = false;
    setExerciseSelectorStatus(`${exerciseName} selected.`);
    closeExerciseOptions();
    addExerciseButton.focus();
}

function handleExerciseSelectorKeydown(event) {
    let options = Array.from(
        exerciseOptions.querySelectorAll(".exercise-option:not(:disabled)")
    );

    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();

        if (exerciseOptions.classList.contains("hidden")) {
            renderExerciseOptions();
            options = Array.from(
                exerciseOptions.querySelectorAll(
                    ".exercise-option:not(:disabled)"
                )
            );
        }

        const direction = event.key === "ArrowDown" ? 1 : -1;
        activeExerciseOptionIndex = Math.max(
            0,
            Math.min(options.length - 1, activeExerciseOptionIndex + direction)
        );

        options.forEach(function (option, index) {
            option.classList.toggle("active", index === activeExerciseOptionIndex);
        });

        if (options[activeExerciseOptionIndex]) {
            options[activeExerciseOptionIndex].scrollIntoView({ block: "nearest" });
        }
    } else if (event.key === "Enter") {
        event.preventDefault();

        if (options[activeExerciseOptionIndex]) {
            selectLibraryExercise(
                options[activeExerciseOptionIndex].dataset.exerciseName
            );
        } else if (selectedLibraryExercise) {
            addExerciseToRoutineForm();
        }
    } else if (event.key === "Escape") {
        closeExerciseOptions();
    }
}

function closeExerciseOptions() {
    exerciseOptions.classList.add("hidden");
    exerciseSearchInput.setAttribute("aria-expanded", "false");
    activeExerciseOptionIndex = -1;
}

function resetExerciseSelector() {
    selectedLibraryExercise = "";
    exerciseSearchInput.value = "";
    addExerciseButton.disabled = true;
    setExerciseSelectorStatus("");
    closeExerciseOptions();
}

function setExerciseSelectorStatus(message, isError = false) {
    exerciseSelectorStatus.textContent = message;
    exerciseSelectorStatus.classList.toggle("error", isError);
}

function renderNewRoutineExercises() {
    newRoutineExercisesContainer.innerHTML = "";

    newRoutineExercises.forEach(function (exercise, index) {
        const exerciseItem = document.createElement("div");

        exerciseItem.className = "new-exercise-item";

        exerciseItem.innerHTML = `
            <span>${escapeHtml(exercise.name)}</span>

            <button
                class="remove-exercise-button"
                data-index="${index}"
            >
                Remove
            </button>
        `;

        newRoutineExercisesContainer.appendChild(exerciseItem);
    });

    document
        .querySelectorAll(".remove-exercise-button")
        .forEach(function (button) {
            button.addEventListener("click", function () {
                const index = Number(button.dataset.index);

                newRoutineExercises.splice(index, 1);
                renderNewRoutineExercises();
                persistWorkspace();
            });
        });
}

saveRoutineButton.addEventListener("click", function () {
    const routineName = routineNameInput.value.trim();
    if (routineName.length > 200 || newRoutineExercises.length > 100) {
        alert('Use a routine name of at most 200 characters and at most 100 exercises.');
        return;
    }

    if (routineName === "") {
        alert("Enter a routine name.");
        return;
    }

    if (newRoutineExercises.length === 0) {
        alert("Add at least one exercise.");
        return;
    }

    if (editingRoutineId) {
        const routine = routines.find(function (item) {
            return item.id === editingRoutineId;
        });

        if (routine) {
            routine.name = routineName;

            routine.exercises = newRoutineExercises.map(
                function (exercise) {
                    return { ...exercise };
                }
            );
        }
    } else {
        routines.push({
            id: createId(),
            name: routineName,

            exercises: newRoutineExercises.map(function (exercise) {
                return { ...exercise };
            })
        });
    }

    resetRoutineForm();
    persistWorkspace();
    renderRoutines();
});

function resetRoutineForm() {
    editingRoutineId = null;
    newRoutineExercises = [];

    routineNameInput.value = "";
    resetExerciseSelector();

    routineFormTitle.textContent = "Create Routine";
    saveRoutineButton.textContent = "Save Routine";

    renderNewRoutineExercises();

    routineFormContainer.classList.add("hidden");
    persistWorkspace();
}

/*
    DISPLAY ROUTINES
*/

function renderRoutines() {
    routinesList.innerHTML = "";

    if (routines.length === 0) {
        routinesList.innerHTML = `
            <div class="empty-state">
                <h2>No routines yet</h2>
                <p>Create your first workout routine.</p>
            </div>
        `;

        return;
    }

    routines.forEach(function (routine) {
        const routineCard = document.createElement("article");

        routineCard.className = "routine-card";

        const exercisesHtml = routine.exercises
            .map(function (exercise) {
                return `<li>${escapeHtml(exercise.name)}</li>`;
            })
            .join("");

        routineCard.innerHTML = `
            <div class="routine-card-header">
                <div>
                    <p class="section-label">Routine</p>
                    <h3>${escapeHtml(routine.name)}</h3>
                </div>

                <span class="muted-text">
                    ${routine.exercises.length} exercises
                </span>
            </div>

            <ul class="routine-exercise-list">
                ${exercisesHtml}
            </ul>

            <div class="routine-card-actions">
                <button
                    class="start-routine-button primary-button"
                    data-id="${routine.id}"
                >
                    Start Workout
                </button>

                <button
                    class="edit-routine-button secondary-button"
                    data-id="${routine.id}"
                >
                    Edit
                </button>

                <button
                    class="delete-routine-button danger-outline-button"
                    data-id="${routine.id}"
                >
                    Delete
                </button>
            </div>
        `;

        routinesList.appendChild(routineCard);
    });

    document
        .querySelectorAll(".start-routine-button")
        .forEach(function (button) {
            button.addEventListener("click", function () {
                startWorkout(button.dataset.id);
            });
        });

    document
        .querySelectorAll(".edit-routine-button")
        .forEach(function (button) {
            button.addEventListener("click", function () {
                openEditRoutineForm(button.dataset.id);
            });
        });

    document
        .querySelectorAll(".delete-routine-button")
        .forEach(function (button) {
            button.addEventListener("click", function () {
                deleteRoutine(button.dataset.id);
            });
        });
}

function deleteRoutine(routineId) {
    const shouldDelete = confirm(
        "Are you sure you want to delete this routine?"
    );

    if (!shouldDelete) {
        return;
    }

    routines = routines.filter(function (routine) {
        return routine.id !== routineId;
    });

    persistWorkspace();
    renderRoutines();
}

/*
    START WORKOUT
*/

function startWorkout(routineId) {
    const selectedRoutine = routines.find(function (routine) {
        return routine.id === routineId;
    });

    if (!selectedRoutine) {
        return;
    }

    if (activeWorkout) {
        const shouldReplace = confirm(
            "Starting this routine will replace your current workout."
        );

        if (!shouldReplace) {
            return;
        }
    }

    activeWorkout = {
        id: createId(),
        routineId: selectedRoutine.id,
        name: selectedRoutine.name,
        startedAt: new Date().toISOString(),

        exercises: selectedRoutine.exercises.map(function (exercise) {
            return {
                id: createId(),
                name: exercise.name,
                notes: "",

                sets: [
                    {
                        id: createId(),
                        weight: "",
                        reps: ""
                    }
                ]
            };
        })
    };

    renderActiveWorkout();
    showPage("workout-page");
}

/*
    DISPLAY ACTIVE WORKOUT
*/

function renderActiveWorkout() {
    persistWorkspace();
    if (!activeWorkout) {
        noActiveWorkout.classList.remove("hidden");
        activeWorkoutContainer.classList.add("hidden");
        return;
    }

    noActiveWorkout.classList.add("hidden");
    activeWorkoutContainer.classList.remove("hidden");

    activeWorkoutName.textContent = activeWorkout.name;

    workoutStartTime.textContent =
        `Started ${formatDate(activeWorkout.startedAt)}`;

    activeExercisesContainer.innerHTML = "";

    activeWorkout.exercises.forEach(function (exercise) {
        const previousExercise = findPreviousExercise(
            exercise.name
        );

        const exerciseCard = document.createElement("article");

        exerciseCard.className = "exercise-card";

        const setRows = exercise.sets
            .map(function (set, setIndex) {
                const previousSet = previousExercise
                    ? previousExercise.sets[setIndex]
                    : null;

                const previousText = previousSet
                    ? `${previousSet.weight || 0} ${previousSet.weightUnit || 'lb'} × ${previousSet.reps || 0}`
                    : "—";

                return `
                    <tr>
                        <td class="set-number">
                            ${setIndex + 1}
                        </td>

                        <td class="previous-value">
                            ${escapeHtml(previousText)}
                        </td>

                        <td>
                            <input
                                type="number"
                                min="0"
                                step="0.5"
                                placeholder="0"
                                value="${escapeHtml(set.weight)}"
                                data-exercise-id="${exercise.id}"
                                data-set-id="${set.id}"
                                data-field="weight"
                            >
                        </td>

                        <td>
                            <input
                                type="number"
                                min="0"
                                step="1"
                                placeholder="0"
                                value="${escapeHtml(set.reps)}"
                                data-exercise-id="${exercise.id}"
                                data-set-id="${set.id}"
                                data-field="reps"
                            >
                        </td>

                        <td>
                            <button
                                class="remove-set-button"
                                data-exercise-id="${exercise.id}"
                                data-set-id="${set.id}"
                            >
                                ✕
                            </button>
                        </td>
                    </tr>
                `;
            })
            .join("");

        exerciseCard.innerHTML = `
            <h3 class="exercise-title">
                ${escapeHtml(exercise.name)}
            </h3>

            <table class="set-table">
                <thead>
                    <tr>
                        <th>Set</th>
                        <th>Previous</th>
                        <th>Weight</th>
                        <th>Reps</th>
                        <th></th>
                    </tr>
                </thead>

                <tbody>
                    ${setRows}
                </tbody>
            </table>

            <button
                class="add-set-button"
                data-exercise-id="${exercise.id}"
            >
                + Add Set
            </button>

            <label class="exercise-note-label">
                Exercise Notes
            </label>

            <textarea
                class="exercise-notes-input"
                data-exercise-id="${exercise.id}"
                placeholder="Example: Increase weight next time"
            >${escapeHtml(exercise.notes)}</textarea>
        `;

        activeExercisesContainer.appendChild(exerciseCard);
    });

    attachWorkoutInputEvents();
    attachExerciseNoteEvents();
    attachAddSetEvents();
    attachRemoveSetEvents();
}

function findPreviousExercise(exerciseName) {
    for (const workout of workoutHistory) {
        const matchingExercise = workout.exercises.find(
            function (exercise) {
                return exercise.name.toLowerCase() ===
                    exerciseName.toLowerCase();
            }
        );

        if (
            matchingExercise &&
            matchingExercise.sets.length > 0
        ) {
            return matchingExercise;
        }
    }

    return null;
}

function attachWorkoutInputEvents() {
    activeExercisesContainer
        .querySelectorAll("input[data-field]")
        .forEach(function (input) {
            input.addEventListener("input", function () {
                updateSetValue(
                    input.dataset.exerciseId,
                    input.dataset.setId,
                    input.dataset.field,
                    input.value
                );
            });
        });
}

function attachExerciseNoteEvents() {
    activeExercisesContainer
        .querySelectorAll(".exercise-notes-input")
        .forEach(function (textarea) {
            textarea.addEventListener("input", function () {
                const exercise = activeWorkout.exercises.find(
                    function (item) {
                        return item.id ===
                            textarea.dataset.exerciseId;
                    }
                );

                if (exercise) {
                    exercise.notes = textarea.value;
                    persistWorkspace();
                }
            });
        });
}

function updateSetValue(exerciseId, setId, field, value) {
    const exercise = activeWorkout.exercises.find(function (item) {
        return item.id === exerciseId;
    });

    if (!exercise) {
        return;
    }

    const set = exercise.sets.find(function (item) {
        return item.id === setId;
    });

    if (set) {
        set[field] = value;
        persistWorkspace();
    }
}

function attachAddSetEvents() {
    document
        .querySelectorAll(".add-set-button")
        .forEach(function (button) {
            button.addEventListener("click", function () {
                addSet(button.dataset.exerciseId);
            });
        });
}

function addSet(exerciseId) {
    const exercise = activeWorkout.exercises.find(function (item) {
        return item.id === exerciseId;
    });

    if (!exercise) {
        return;
    }

    const previousSet =
        exercise.sets[exercise.sets.length - 1];

    exercise.sets.push({
        id: createId(),
        weight: previousSet ? previousSet.weight : "",
        reps: previousSet ? previousSet.reps : ""
    });

    renderActiveWorkout();
}

function attachRemoveSetEvents() {
    document
        .querySelectorAll(".remove-set-button")
        .forEach(function (button) {
            button.addEventListener("click", function () {
                removeSet(
                    button.dataset.exerciseId,
                    button.dataset.setId
                );
            });
        });
}

function removeSet(exerciseId, setId) {
    const exercise = activeWorkout.exercises.find(function (item) {
        return item.id === exerciseId;
    });

    if (!exercise) {
        return;
    }

    if (exercise.sets.length === 1) {
        exercise.sets[0].weight = "";
        exercise.sets[0].reps = "";
    } else {
        exercise.sets = exercise.sets.filter(function (set) {
            return set.id !== setId;
        });
    }

    renderActiveWorkout();
}

/*
    FINISH OR CANCEL WORKOUT
*/

finishWorkoutButton.addEventListener("click", function () {
    if (!activeWorkout) {
        return;
    }
    if (Array.from(activeExercisesContainer.querySelectorAll('input[type="number"]'))
        .some(input => !input.reportValidity())) return;
    if (activeWorkout.exercises.reduce((count, exercise) => count + exercise.sets.length, 0) > 2000) {
        alert('A workout can contain at most 2,000 sets.');
        return;
    }

    const completedTime = new Date();
    const completedWorkout = {
        ...activeWorkout,
        completedAt: completedTime.toISOString(),
        workoutDate: `${completedTime.getFullYear()}-${String(completedTime.getMonth() + 1).padStart(2, '0')}-${String(completedTime.getDate()).padStart(2, '0')}`,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,

        exercises: activeWorkout.exercises.map(function (exercise) {
            return {
                ...exercise,

                sets: exercise.sets.filter(function (set) {
                    return (
                        set.weight !== "" ||
                        set.reps !== ""
                    );
                })
            };
        })
    };

    const hasAtLeastOneSet =
        completedWorkout.exercises.some(function (exercise) {
            return exercise.sets.length > 0;
        });

    if (!hasAtLeastOneSet) {
        alert("Enter at least one set before finishing.");
        return;
    }

    const previousHistory = workoutHistory;
    const previousDraft = activeWorkout;
    workoutHistory = [completedWorkout, ...workoutHistory];
    activeWorkout = null;
    if (!persistWorkspace()) {
        // Keep the entered workout visible until the whole snapshot is durable.
        workoutHistory = previousHistory;
        activeWorkout = previousDraft;
        persistWorkspace();
        return;
    }

    renderActiveWorkout();
    renderHistory();
    showPage("history-page");
});

cancelWorkoutButton.addEventListener("click", function () {
    if (!activeWorkout) {
        return;
    }

    const shouldCancel = confirm(
        "Cancel this workout? Your entered sets will be lost."
    );

    if (!shouldCancel) {
        return;
    }

    activeWorkout = null;
    renderActiveWorkout();
});

/*
    HISTORY
*/

function renderHistory() {
    renderExerciseHistoryOptions();

    historyList.innerHTML = "";

    if (workoutHistory.length === 0) {
        historyList.innerHTML = `
            <div class="empty-state">
                <h2>No workout history</h2>
                <p>Completed workouts will appear here.</p>
            </div>
        `;

        return;
    }

    workoutHistory.forEach(function (workout) {
        const historyCard = document.createElement("article");

        historyCard.className = "history-card";

        const exerciseHistoryHtml = workout.exercises
            .map(function (exercise) {
                if (exercise.sets.length === 0) {
                    return "";
                }

                const setsHtml = exercise.sets
                    .map(function (set) {
                        return `
                            <span class="history-set">
                                ${escapeHtml(set.weight || 0)} ${escapeHtml(set.weightUnit || 'lb')} × ${escapeHtml(set.reps || 0)}
                            </span>
                        `;
                    })
                    .join("");

                const notesHtml = exercise.notes
                    ? `
                        <p class="note-display">
                            ${escapeHtml(exercise.notes)}
                        </p>
                    `
                    : "";

                return `
                    <div class="history-exercise">
                        <h4>${escapeHtml(exercise.name)}</h4>
                        <div>${setsHtml}</div>
                        ${notesHtml}
                    </div>
                `;
            })
            .join("");

        historyCard.innerHTML = `
            <div class="history-card-header">
                <div>
                    <p class="section-label">
                        Completed workout
                    </p>

                    <h3>${escapeHtml(workout.name)}</h3>
                </div>

                <span class="muted-text">
                    ${formatDate(workout.completedAt)}
                </span>
            </div>

            <div class="history-exercise-list">
                ${exerciseHistoryHtml}
            </div>
        `;

        historyList.appendChild(historyCard);
    });
}

function renderExerciseHistoryOptions() {
    const exerciseNames = [];

    workoutHistory.forEach(function (workout) {
        workout.exercises.forEach(function (exercise) {
            const alreadyIncluded = exerciseNames.some(
                function (name) {
                    return (
                        name.toLowerCase() ===
                        exercise.name.toLowerCase()
                    );
                }
            );

            if (
                !alreadyIncluded &&
                exercise.sets.length > 0
            ) {
                exerciseNames.push(exercise.name);
            }
        });
    });

    exerciseNames.sort();

    exerciseHistorySelect.innerHTML = `
        <option value="">Select an exercise</option>
    `;

    exerciseNames.forEach(function (exerciseName) {
        const option = document.createElement("option");

        option.value = exerciseName;
        option.textContent = exerciseName;

        exerciseHistorySelect.appendChild(option);
    });

    exerciseHistorySelect.value =
        selectedExerciseHistory;

    renderSpecificExerciseHistory();
}

exerciseHistorySelect.addEventListener(
    "change",
    function () {
        selectedExerciseHistory =
            exerciseHistorySelect.value;

        renderSpecificExerciseHistory();
    }
);

function renderSpecificExerciseHistory() {
    exerciseHistoryResults.innerHTML = "";

    if (!selectedExerciseHistory) {
        return;
    }

    const matchingSessions = [];

    workoutHistory.forEach(function (workout) {
        const exercise = workout.exercises.find(
            function (item) {
                return (
                    item.name.toLowerCase() ===
                    selectedExerciseHistory.toLowerCase()
                );
            }
        );

        if (
            exercise &&
            exercise.sets.length > 0
        ) {
            matchingSessions.push({
                workoutName: workout.name,
                completedAt: workout.completedAt,
                exercise: exercise
            });
        }
    });

    if (matchingSessions.length === 0) {
        exerciseHistoryResults.innerHTML = `
            <p class="muted-text">
                No history found for this exercise.
            </p>
        `;

        return;
    }

    matchingSessions.forEach(function (session) {
        const entry = document.createElement("div");

        entry.className = "exercise-history-entry";

        const setsHtml = session.exercise.sets
            .map(function (set) {
                return `
                    <span class="history-set">
                        ${escapeHtml(set.weight || 0)} ${escapeHtml(set.weightUnit || 'lb')} × ${escapeHtml(set.reps || 0)}
                    </span>
                `;
            })
            .join("");

        const notesHtml = session.exercise.notes
            ? `
                <p class="note-display">
                    ${escapeHtml(session.exercise.notes)}
                </p>
            `
            : "";

        entry.innerHTML = `
            <h4>${escapeHtml(session.workoutName)}</h4>

            <p class="muted-text">
                ${formatDate(session.completedAt)}
            </p>

            <div>${setsHtml}</div>

            ${notesHtml}
        `;

        exerciseHistoryResults.appendChild(entry);
    });
}

clearHistoryButton.addEventListener("click", function () {
    if (workoutHistory.length === 0) {
        return;
    }

    const shouldClear = confirm(
        "Are you sure you want to delete all workout history?"
    );

    if (!shouldClear) {
        return;
    }

    workoutHistory = [];
    selectedExerciseHistory = "";

    persistWorkspace();

    renderHistory();
});

/*
    STORAGE AND HELPERS
*/

function workspaceSnapshot() {
    return {
        version: 1, routines, history: workoutHistory, draft: activeWorkout, sync: workspaceSync,
        routineDraft: routineFormContainer.classList.contains('hidden') ? null : {
            name: routineNameInput.value, editingId: editingRoutineId,
            exercises: newRoutineExercises
        }
    };
}

function persistWorkspace() {
    if (hydratingWorkspace || !workspaceScope) return true;
    const notice = document.querySelector('#workspace-status');
    try {
        let state = workspaceSnapshot();
        if (window.CloudSync) state = window.CloudSync.stage(workspacePrevious, state);
        workspaceStorage.save(workspaceScope, state);
        workspaceSync = state.sync;
        workspacePrevious = JSON.parse(JSON.stringify(state));
        renderSyncStatus();
        if (state.sync?.enabled && state.sync.queue.length && !state.sync.error && !state.sync.conflict) {
            const scope = {...workspaceScope};
            queueMicrotask(() => cloudEngine?.run(scope));
        }
        return true;
    } catch (error) {
        notice.textContent = `${workspaceScope.profileName}: NOT saved to browser storage. ${error.message} Keep this page open or download a backup for recovery.`;
        document.querySelector('#retry-local-save').hidden = false;
        return false;
    }
}

function displayWorkspace(state, scope, changePage) {
    hydratingWorkspace = true;
    try {
        workspaceScope = scope;
        workspaceSync = state?.sync || null;
        workspacePrevious = state ? JSON.parse(JSON.stringify(state)) : null;
        routines = state?.routines || [];
        workoutHistory = state?.history || [];
        activeWorkout = state?.draft || null;
        selectedExerciseHistory = '';
        resetRoutineForm();
        if (state?.routineDraft) {
            editingRoutineId = state.routineDraft.editingId;
            newRoutineExercises = state.routineDraft.exercises;
            routineNameInput.value = state.routineDraft.name;
            routineFormTitle.textContent = editingRoutineId ? 'Edit Routine' : 'Create Routine';
            saveRoutineButton.textContent = editingRoutineId ? 'Save Changes' : 'Save Routine';
            routineFormContainer.classList.remove('hidden');
            renderNewRoutineExercises();
        }
        renderRoutines();
        renderHistory();
        renderActiveWorkout();
        if (changePage) showPage(activeWorkout ? 'workout-page' : 'routines-page');
        renderSyncStatus();
    } finally { hydratingWorkspace = false; }
}

function acceptCloudState(scope, state, entities) {
    if (!workspaceScope || workspaceStorage.key(scope) !== workspaceStorage.key(workspaceScope)) return;
    if (entities) displayWorkspace(state, workspaceScope, false);
    else {
        workspaceSync = state.sync;
        workspacePrevious = JSON.parse(JSON.stringify(state));
        renderSyncStatus();
    }
}

function renderSyncStatus() {
    if (!workspaceScope) return;
    const sync = workspaceSync;
    const status = cloudEngine?.status(workspaceScope) || {};
    const dirty = workspaceStorage.isUnsaved(workspaceScope);
    document.querySelector('#workspace-status').textContent = dirty
        ? `${workspaceScope.profileName}: NOT saved locally. Keep this page open and download recovery before leaving.`
        : `${workspaceScope.profileName}: routines, history, and drafts saved on this device. Drafts are not synced.`;
    document.querySelector('#retry-local-save').hidden = !dirty;
    const count = sync?.queue.length || 0;
    const hasLocalRecords = routines.length > 0 || workoutHistory.length > 0;
    const error = sync?.error || status.message;
    document.querySelector('#cloud-status').textContent = sync?.conflict
        ? `Sync paused: another device changed this profile. Your pending work is retained. ${error || ''}`
        : error ? `Needs attention: ${error}${count ? ` ${count} pending save(s) retained on this device.` : ''}`
        : status.running ? 'Syncing with Supabase...'
        : !sync?.enabled ? hasLocalRecords
            ? 'Local-only records need review before upload. Your saved cloud data will load after you choose how to handle these records.'
            : 'Connecting to your saved cloud routines and history...'
        : count ? `Saved locally / ${count} pending cloud save(s).`
        : !routineFormContainer.classList.contains('hidden') ? 'Cloud queue is empty. Save or cancel routine edits before cloud refresh.'
        : 'Synced with Supabase at the last refresh. Refresh to check for changes on another device.';
    const enable = document.querySelector('#enable-cloud-sync');
    enable.hidden = Boolean(sync?.enabled) || (!hasLocalRecords && !error);
    enable.disabled = Boolean(status.running || dirty || !cloudEngine);
    enable.textContent = hasLocalRecords ? 'Upload local data & connect cloud' : 'Retry cloud connection';
    const refresh = document.querySelector('#refresh-cloud-sync');
    refresh.hidden = !sync?.enabled;
    refresh.disabled = Boolean(status.running || dirty);
    const keep = document.querySelector('#keep-local-conflict');
    keep.hidden = !sync?.conflict;
    keep.disabled = Boolean(status.running || dirty);
    const useCloud = document.querySelector('#use-cloud-copy');
    useCloud.hidden = !(sync?.conflict || error || (!sync?.enabled && (routines.length || workoutHistory.length)));
    useCloud.disabled = Boolean(status.running || dirty);
}

window.WorkoutTracker = {
    activate(scope) {
        const same = scope && workspaceScope && workspaceStorage.key(scope) === workspaceStorage.key(workspaceScope);
        if (same) return;
        const state = scope ? workspaceStorage.load(scope) : null;
        displayWorkspace(state, scope, true);
        if (scope && workspaceStorage.isUnsaved(scope)) persistWorkspace();
        if (scope) queueMicrotask(() => cloudEngine?.connect(scope));
    },
    setCloudSession(client, userId) {
        const project = window.WORKOUT_SUPABASE_CONFIG?.url ? new URL(window.WORKOUT_SUPABASE_CONFIG.url).hostname : null;
        cloudEngine?.setSession(client, userId, project);
        if (workspaceScope) {
            const scope = {...workspaceScope};
            queueMicrotask(() => cloudEngine?.connect(scope));
        }
    },
    recovery: () => workspaceStorage.recovery()
};

function syncCurrent(retry = false) {
    if (workspaceScope && cloudEngine) return cloudEngine.run({...workspaceScope}, retry);
}

document.querySelector('#enable-cloud-sync').addEventListener('click', () => {
    if (!workspaceScope || !cloudEngine) return;
    if (confirm(`${workspaceScope.profileName}: enable sync and upload ${routines.length} local routine(s) and ${workoutHistory.length} completed workout(s)? Cloud records will be merged; differing IDs that conflict will pause the upload. Drafts stay local.`)) {
        cloudEngine.enable({...workspaceScope});
    }
});
document.querySelector('#refresh-cloud-sync').addEventListener('click', () => syncCurrent(true));
document.querySelector('#keep-local-conflict').addEventListener('click', () => {
    if (workspaceScope && confirm('Reapply your pending changes over the latest cloud data? This can replace newer routine edits. An archive of your current local work will be kept in backups.')) {
        cloudEngine.keepLocal({...workspaceScope});
    }
});
document.querySelector('#use-cloud-copy').addEventListener('click', () => {
    if (workspaceScope && confirm('Display the cloud copy and stop pending local changes? Your current local work and queue will be archived in backups. Unsaved routine-form edits will be archived; unfinished workouts stay local.')) {
        cloudEngine.enable({...workspaceScope}, true);
    }
});
document.querySelector('#retry-local-save').addEventListener('click', persistWorkspace);
routineNameInput.addEventListener('input', persistWorkspace);
window.addEventListener('online', () => syncCurrent(true));
window.addEventListener('focus', () => syncCurrent(true));
document.addEventListener('visibilitychange', () => { if (!document.hidden) syncCurrent(true); });
window.addEventListener('beforeunload', function (event) {
    if (workspaceStorage.hasUnsaved()) { event.preventDefault(); event.returnValue = ''; }
});

function createId() {
    if (crypto.randomUUID) {
        return crypto.randomUUID();
    }

    return `${Date.now()}-${Math.random()}`;
}

function formatDate(dateString) {
    const date = new Date(dateString);

    return date.toLocaleString([], {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit"
    });
}

function escapeHtml(value) {
    const temporaryElement =
        document.createElement("div");

    temporaryElement.textContent = value == null ? "" : String(value);

    return temporaryElement.innerHTML.replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/*
    INITIAL PAGE LOAD
*/

renderRoutines();
renderHistory();
renderActiveWorkout();
