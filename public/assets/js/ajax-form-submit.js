$(document).ready(function ($) {
    $(document).on("submit", ".ajax-submit", function (e) {
        e.preventDefault();
        let formData = new FormData(this);
        let _this = $(this);
        let _url =
            _this.attr("action") || _this.data("url") || "php/submit.php";
        let _type = _this.attr("method") || "POST";
        let _callback = _this.data("callback") || "";
        let _reload = _this.data("reload") || "url";
        let _alert = _this.data("alert") == true ? true : false;
        let _toast = _this.data("toast") == true ? true : false;
        let _error = _this.data("error") == false ? false : true;
        let _updateBtn = _this.data("update-btn") == false ? false : true;
        let _return = _this.data("return");
        let _confirm = _this.data("confirm");
        let _submitButton = _this.find('button[type = "submit"]');

        let buttonHtml = _submitButton.html();
        let $button = $("<div>").html(buttonHtml);
        $button.find(".waves-ripple").remove();
        let _buttonHtml = $button.html();

        if (_confirm) {
            try {
                Swal.fire({
                    // title: 'Confirmation!',
                    html: _confirm,
                    icon: "question",
                    showCancelButton: true,
                    confirmButtonText: "Yes, I'm sure!",
                }).then((result) => {
                    if (result.isConfirmed) {
                        ajax_submit();
                    }
                });
            } catch (e) {
                if (confirm(_confirm)) {
                    ajax_submit();
                }
            }
        } else {
            ajax_submit();
        }

        function ajax_submit() {
            $.ajax({
                type: _type,
                url: _url,
                data: formData,
                cache: false,
                processData: false,
                contentType: false,
                headers: {
                    "X-CSRF-TOKEN": $('meta[name="csrf-token"]').attr(
                        "content"
                    ), // set the CSRF token
                },
                beforeSend: function () {
                    _submitButton
                        .html(
                            `<span class="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span> ${_buttonHtml}`
                        )
                        .prop("disabled", true);
                },
                success: function (result) {
                    if (result == _return) {
                        if (_updateBtn) {
                            _submitButton.html(result);
                        } else {
                            _submitButton.html(_buttonHtml);
                        }
                        if (_toast) {
                            __toast("", result, "success");
                        }
                        if (_alert) {
                            try {
                                Swal.fire("", result, "success").then(() => {
                                    ajax_reload(result);
                                });
                            } catch (e) {
                                alert(result);
                                ajax_reload(result);
                            }
                        } else {
                            ajax_reload(result);
                        }
                    } else {
                        _submitButton.html(_buttonHtml).prop("disabled", false);
                        if (_error) {
                            __alert("", result, "error");
                        }
                        if (_reload == "function") {
                            if (typeof window[_callback] === "function") {
                                window[_callback](_this, result);
                            }
                        }
                    }
                },
                error: function (error) {
                    _submitButton.html(_buttonHtml).prop("disabled", false);
                    if (_error) {
                        // Laravel's `message` is only the FIRST problem plus "(and N more
                        // errors)", which leaves the user guessing. List every field error.
                        let errorMessage;
                        let fieldErrors =
                            error.responseJSON && error.responseJSON.errors;
                        if (fieldErrors && typeof fieldErrors === "object") {
                            let lines = [];
                            Object.keys(fieldErrors).forEach(function (key) {
                                let v = fieldErrors[key];
                                (Array.isArray(v) ? v : [v]).forEach(function (m) {
                                    lines.push(m);
                                });
                            });
                            errorMessage = lines.join("<br>");
                        }
                        if (!errorMessage) {
                            errorMessage =
                                error.responseJSON && error.responseJSON.message
                                    ? error.responseJSON.message
                                    : error.responseText || "Something went wrong!";
                        }
                        __alert("", errorMessage, "error");
                    }
                    if (_reload == "function") {
                        if (typeof window[_callback] === "function") {
                            window[_callback](_this, error);
                        }
                    }
                },
            });
        }
        function ajax_reload(result) {
            if (_reload == "ajax") {
                if (typeof page_loader === "function") {
                    if (_callback != "") {
                        page_loader(_callback);
                    } else {
                        page_loader();
                    }
                }
            } else if (_reload == "modal") {
                _this.parents(".modal").addClass("reload").modal("hide");
            } else if (_reload == "reload") {
                window.location.reload();
            } else if (_reload == "back") {
                window.history.back();
            } else if (_reload == "function") {
                if (typeof window[_callback] === "function") {
                }
                window[_callback](_this, result);
            } else if (_callback != "") {
                window.location.href = _callback;
            }
        }
        return false;
    });
});
function __alert(head = "", message = "", type = "success", callback = null) {
    try {
        Swal.fire(head, message, type).then(() => {
            if (typeof callback === "function") {
                callback();
            }
        });
    } catch (error) {
        alert(message);
    }
}
function __toast(head = "", message = "", type = "success") {
    try {
        const Toast = Swal.mixin({
            toast: true,
            position: "bottom-end",
            showConfirmButton: false,
            timer: 3000,
            timerProgressBar: true,
            didOpen: (toast) => {
                toast.addEventListener("mouseenter", Swal.stopTimer);
                toast.addEventListener("mouseleave", Swal.resumeTimer);
            },
        });
        Toast.fire({
            icon: type,
            title: message,
        });
    } catch (r) {}
}
